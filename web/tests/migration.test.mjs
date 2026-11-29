import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { testDatabase } from './support.mjs';
import { migrate } from '../scripts/migrate.mjs';
import { importDesktop } from '../lib/import-desktop.mjs';
import { createJournal } from '../lib/journal.mjs';

test('migrace schématu se aplikují právě jednou', async () => {
  const pool = await testDatabase(false);
  try {
    await migrate(pool);
    await migrate(pool);
    assert.equal((await pool.query('SELECT * FROM schema_migrations')).rows.length, 3);
    assert.equal((await pool.query('SELECT * FROM visits')).rows.length, 0);
  } finally {
    await pool.end();
  }
});

test('SQLite import zachová identifikátory, časy a audit a odmítne druhý import', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'denik-import-')),
    path = join(directory, 'source.sqlite3');
  const pool = await testDatabase(),
    sqlite = new DatabaseSync(path);
  try {
    sqlite.exec(
      await readFile(
        new URL(
          '../../src/provozni_denik/infrastructure/database/migrations/001_initial.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    sqlite.exec('PRAGMA user_version=1');
    const visit = {
      id: 12,
      person: 'Původní osoba',
      room: 'S1',
      purpose: 'Kontrola',
      escort: '',
      arrived_at: '2026-10-01T10:00:00+00:00',
      departed_at: null,
      created_by: 'desktop-user',
    };
    sqlite.prepare('INSERT INTO visits VALUES(?,?,?,?,?,?,?,?)').run(...Object.values(visit));
    sqlite
      .prepare('INSERT INTO audit_events VALUES(?,?,?,?,?,?,?,?)')
      .run(24, 12, 'arrival', visit.arrived_at, 'desktop-user', null, JSON.stringify(visit), '');
    const result = await importDesktop(pool, path);
    assert.deepEqual(result, { visits: 1, events: 1 });
    const journal = createJournal(pool),
      imported = (await journal.list())[0];
    assert.equal(imported.id, 12);
    assert.equal(imported.created_by, 'desktop-user');
    assert.equal(imported.arrived_at.toISOString(), '2026-10-01T10:00:00.000Z');
    assert.equal((await journal.history(12))[0].id, 24);
    const next = await journal.arrive(
      { person: 'Nová osoba', room: 'S1', purpose: 'Test' },
      'web-user',
    );
    assert.equal(next.id, 13);
    assert.equal((await journal.history(13))[0].id, 25);
    await assert.rejects(importDesktop(pool, path), /není prázdná/);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM visits').get().count, 1);
  } finally {
    sqlite.close();
    await pool.end();
    await rm(directory, { recursive: true, force: true });
  }
});
