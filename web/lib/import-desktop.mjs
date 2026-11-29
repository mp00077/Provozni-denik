import { resolve } from 'node:path';
import { transaction } from './db.mjs';

export async function importDesktop(pool, filename) {
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(resolve(filename), { readOnly: true });
  try {
    if (![1, 2].includes(sqlite.prepare('PRAGMA user_version').get().user_version))
      throw new Error('Nepodporovaná verze SQLite databáze.');
    sqlite.exec('BEGIN');
    const visits = sqlite.prepare('SELECT * FROM visits ORDER BY id').all();
    const events = sqlite.prepare('SELECT * FROM audit_events ORDER BY id').all();
    sqlite.exec('COMMIT');
    await transaction(pool, async (client) => {
      await client.query('LOCK TABLE visits, audit_events IN ACCESS EXCLUSIVE MODE');
      if ((await client.query('SELECT id FROM visits LIMIT 1')).rowCount)
        throw new Error('Cílová databáze není prázdná. Import byl odmítnut.');
      for (const v of visits)
        await client.query(
          `INSERT INTO visits(id,person,room,purpose,escort,arrived_at,departed_at,created_by)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [v.id, v.person, v.room, v.purpose, v.escort, v.arrived_at, v.departed_at, v.created_by],
        );
      for (const e of events)
        await client.query(
          `INSERT INTO audit_events(id,visit_id,event_type,occurred_at,actor,before_json,after_json,reason)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            e.id,
            e.visit_id,
            e.event_type,
            e.occurred_at,
            e.actor,
            e.before_json,
            e.after_json,
            e.reason,
          ],
        );
      for (const table of ['visits', 'audit_events'])
        await client.query(`SELECT setval(pg_get_serial_sequence('${table}','id'),
        COALESCE((SELECT MAX(id) FROM ${table}),1), EXISTS(SELECT 1 FROM ${table}))`);
    });
    return { visits: visits.length, events: events.length };
  } finally {
    sqlite.close();
  }
}
