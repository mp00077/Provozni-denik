import { transaction } from './db.mjs';
import { AppError } from './errors.mjs';
import { visitInput, visitId, text, visitTime } from './validation.mjs';

async function event(client, id, type, actor, before, after, reason = '') {
  await client.query(
    `INSERT INTO audit_events(visit_id,event_type,actor,before_json,after_json,reason)
    VALUES($1,$2,$3,$4,$5,$6)`,
    [id, type, actor, before ? JSON.stringify(before) : null, JSON.stringify(after), reason],
  );
}
async function lockedVisit(client, id) {
  const { rows } = await client.query('SELECT * FROM visits WHERE id=$1 FOR UPDATE', [id]);
  if (!rows[0]) throw new AppError('Záznam nebyl nalezen.', 404);
  return rows[0];
}
function translate(error) {
  if (error.code === '23505')
    throw new AppError('Tato osoba má v serverovně již otevřenou návštěvu.', 409);
  throw error;
}
export function createJournal(pool) {
  return {
    async list() {
      const { rows } = await pool.query('SELECT * FROM visits ORDER BY id DESC');
      return rows;
    },
    async arrive(input, operator) {
      const { person, room, purpose, escort } = visitInput(input);
      const arrivedAt = visitTime(input.arrived_at);
      const actor = text(operator, 'Operátor', 150);
      try {
        return await transaction(pool, async (client) => {
          const {
            rows: [visit],
          } = await client.query(
            `INSERT INTO visits(person,room,purpose,escort,created_by,arrived_at)
            VALUES($1,$2,$3,$4,$5,COALESCE($6::timestamptz,clock_timestamp())) RETURNING *`,
            [person, room, purpose, escort, actor, arrivedAt],
          );
          await event(client, visit.id, 'arrival', actor, null, visit);
          return visit;
        });
      } catch (error) {
        translate(error);
      }
    },
    async depart(value, operator, input = {}) {
      const departedAt = visitTime(input.departed_at);
      const id = visitId(value),
        actor = text(operator, 'Operátor', 150);
      return transaction(pool, async (client) => {
        const before = await lockedVisit(client, id);
        if (before.departed_at) throw new AppError('Návštěva je již uzavřena.', 409);
        if (departedAt && new Date(departedAt) < new Date(before.arrived_at)) {
          throw new AppError('Odchod nesmí být před příchodem.');
        }
        const {
          rows: [visit],
        } = await client.query(
          `UPDATE visits SET departed_at=COALESCE($2::timestamptz,GREATEST(clock_timestamp(),arrived_at))
          WHERE id=$1 RETURNING *`,
          [id, departedAt],
        );
        await event(client, id, 'departure', actor, before, visit);
        return visit;
      });
    },
    async correct(value, input, operator) {
      const id = visitId(value),
        actor = text(operator, 'Operátor', 150);
      const { person, room, purpose, escort } = visitInput(input);
      const reason = text(input.reason, 'Důvod opravy', 1000);
      try {
        return await transaction(pool, async (client) => {
          const before = await lockedVisit(client, id);
          const {
            rows: [visit],
          } = await client.query(
            `UPDATE visits SET person=$1,room=$2,purpose=$3,escort=$4
            WHERE id=$5 RETURNING *`,
            [person, room, purpose, escort, id],
          );
          await event(client, id, 'correction', actor, before, visit, reason);
          return visit;
        });
      } catch (error) {
        translate(error);
      }
    },
    async history(value) {
      const id = visitId(value);
      const { rows } = await pool.query(
        'SELECT * FROM audit_events WHERE visit_id=$1 ORDER BY id DESC',
        [id],
      );
      return rows;
    },
    async backup() {
      return transaction(
        pool,
        async (client) => {
          const visits = (await client.query('SELECT * FROM visits ORDER BY id')).rows;
          const audit_events = (await client.query('SELECT * FROM audit_events ORDER BY id')).rows;
          return {
            format: 'provozni-denik',
            schema_version: 1,
            exported_at: new Date().toISOString(),
            visits,
            audit_events,
          };
        },
        true,
      );
    },
  };
}
