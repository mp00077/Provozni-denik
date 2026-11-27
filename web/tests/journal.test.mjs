import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testDatabase } from './support.mjs';
import { createJournal } from '../lib/journal.mjs';
import { exportCsv } from '../lib/csv.mjs';

test('PostgreSQL evidence, audit, rollback a konzistentní záloha', async (t) => {
  const pool = await testDatabase(),
    journal = createJournal(pool);
  let visit;
  try {
    await t.test('příchod ukládá operátora a audit', async () => {
      visit = await journal.arrive(
        { person: ' Jan Novák ', room: 'S1', purpose: 'Údržba' },
        'operator-1',
      );
      assert.equal(visit.person, 'Jan Novák');
      assert.equal(visit.created_by, 'operator-1');
      assert.equal(visit.departed_at, null);
      const [event] = await journal.history(visit.id);
      assert.equal(event.event_type, 'arrival');
      assert.equal(event.before_json, null);
      assert.equal(event.after_json.person, 'Jan Novák');
    });
    await t.test('duplicitní příchod nic nezapíše', async () => {
      await assert.rejects(
        journal.arrive({ person: 'Jan Novák', room: 'S1', purpose: 'Test' }, 'other'),
        { status: 409 },
      );
      assert.equal((await journal.list()).length, 1);
      assert.equal((await journal.history(visit.id)).length, 1);
    });
    await t.test('oprava vyžaduje důvod a zachová původní hodnoty', async () => {
      const fields = { person: 'Jan Novák', room: 'S1', purpose: 'Kontrola', escort: '' };
      await assert.rejects(journal.correct(visit.id, fields, 'operator-2'), { status: 400 });
      await journal.correct(visit.id, { ...fields, reason: 'Upřesnění' }, 'operator-2');
      const [event] = await journal.history(visit.id);
      assert.equal(event.before_json.purpose, 'Údržba');
      assert.equal(event.after_json.purpose, 'Kontrola');
      assert.equal(event.actor, 'operator-2');
      assert.equal(event.reason, 'Upřesnění');
    });
    await t.test('SQL trigger odmítá úpravy auditní historie', async () => {
      await assert.rejects(
        pool.query("UPDATE audit_events SET actor='changed'"),
        /cannot be modified/,
      );
      await assert.rejects(pool.query('DELETE FROM audit_events'), /cannot be modified/);
    });
    await t.test('selhání auditu vrátí změny návštěvy', async () => {
      const failingPool = {
        connect: async () => {
          const client = await pool.connect();
          return {
            release: client.release,
            query: (sql, values) => {
              if (sql.includes('INSERT INTO audit_events')) throw new Error('audit failure');
              return client.query(sql, values);
            },
          };
        },
      };
      await assert.rejects(
        createJournal(failingPool).depart(visit.id, 'operator-1'),
        /audit failure/,
      );
      assert.equal((await journal.list())[0].departed_at, null);
      await assert.rejects(
        createJournal(failingPool).arrive(
          { person: 'Jiná osoba', room: 'S1', purpose: 'Test' },
          'operator-1',
        ),
        /audit failure/,
      );
      assert.equal((await journal.list()).length, 1);
    });
    await t.test('souběžné odchody vytvoří právě jednu událost', async () => {
      const results = await Promise.allSettled([
        journal.depart(visit.id, 'operator-1'),
        journal.depart(visit.id, 'operator-2'),
      ]);
      assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
      assert.equal(
        (await journal.history(visit.id)).filter((x) => x.event_type === 'departure').length,
        1,
      );
      assert.ok((await journal.list())[0].departed_at);
    });
    await t.test('uzavřená návštěva neblokuje další příchod', async () => {
      const next = await journal.arrive(
        { person: 'Jan Novák', room: 'S1', purpose: 'Další návštěva' },
        'operator-1',
      );
      assert.notEqual(next.id, visit.id);
    });
    await t.test('záloha obsahuje návštěvy i audit', async () => {
      const backup = await journal.backup();
      assert.equal(backup.schema_version, 1);
      assert.equal(backup.visits.length, 2);
      assert.equal(backup.audit_events.length, 4);
      assert.ok(backup.exported_at);
    });
  } finally {
    await pool.end();
  }
});
test('CSV zachovává češtinu, uvozovky a chrání vzorce', () => {
  const csv = exportCsv([
    {
      id: 1,
      person: '=1+1',
      purpose: 'Kontrola; "síť"',
      room: 'Žlutá',
      arrived_at: new Date('2026-01-01T00:00:00Z'),
    },
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=1+1"'));
  assert.ok(csv.includes('"Kontrola; ""síť"""'));
  assert.ok(csv.includes('Žlutá'));
});
