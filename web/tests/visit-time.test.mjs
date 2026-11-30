import test from 'node:test';
import assert from 'node:assert/strict';
import { testDatabase } from './support.mjs';
import { createJournal } from '../lib/journal.mjs';
import { visitTime } from '../lib/validation.mjs';
import { localVisitTime } from '../components/visit-time.mjs';

test('Explicit visit timestamps require valid dates and timezone', () => {
  for (const value of [
    '',
    null,
    'invalid',
    '2026-02-30T10:00:00Z',
    '2026-11-29T10:00:00',
    '2026-11-29T24:00:00Z',
  ]) {
    assert.throws(() => visitTime(value));
  }
  assert.equal(visitTime('2026-11-29T09:00:00+01:00'), '2026-11-29T08:00:00.000Z');
  const local = new Date(2026, 10, 29, 9, 12, 34);
  assert.equal(localVisitTime(local), '2026-11-29T09:12:34');
});

test('Manual arrival and departure preserve audit and reject reversed times atomically', async () => {
  const pool = await testDatabase();
  try {
    const journal = createJournal(pool);
    const visit = await journal.arrive(
      { person: 'Čas', room: 'S1', purpose: 'Kontrola', arrived_at: '2026-11-29T09:00:00+01:00' },
      'operator',
    );
    await assert.rejects(
      journal.depart(visit.id, 'operator', {
        departed_at: '2026-11-29T07:59:59Z',
      }),
      /před příchodem/,
    );
    assert.equal((await journal.list())[0].departed_at, null);
    assert.equal((await journal.history(visit.id)).length, 1);
    const closed = await journal.depart(visit.id, 'operator', {
      departed_at: '2026-11-29T09:30:00+01:00',
    });
    assert.equal(new Date(closed.arrived_at).toISOString(), '2026-11-29T08:00:00.000Z');
    assert.equal(new Date(closed.departed_at).toISOString(), '2026-11-29T08:30:00.000Z');
    const [event] = await journal.history(visit.id);
    assert.equal(new Date(event.after_json.departed_at).toISOString(), '2026-11-29T08:30:00.000Z');
    assert.notEqual(new Date(event.occurred_at).toISOString(), '2026-11-29T08:30:00.000Z');
  } finally {
    await pool.end();
  }
});
