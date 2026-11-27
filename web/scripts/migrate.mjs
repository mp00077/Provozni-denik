import { readdir, readFile } from 'node:fs/promises';
import { getPool } from '../lib/db.mjs';

export async function migrate(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(74201927)');
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())',
    );
    const directory = new URL('../db/migrations/', import.meta.url);
    for (const filename of (await readdir(directory))
      .filter((name) => name.endsWith('.sql'))
      .sort()) {
      if (
        (await client.query('SELECT name FROM schema_migrations WHERE name=$1', [filename]))
          .rowCount
      )
        continue;
      await client.query(await readFile(new URL(filename, directory), 'utf8'));
      await client.query('INSERT INTO schema_migrations(name) VALUES($1)', [filename]);
      console.log(`Migrace: ${filename}`);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
if (
  process.argv[1] &&
  import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href
) {
  const pool = getPool();
  try {
    await migrate(pool);
  } finally {
    await pool.end();
  }
}
