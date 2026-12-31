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
      if (filename === '004_authentik.sql' && process.env.AUTHENTIK_USERS_JSON) {
        const mapping = JSON.parse(process.env.AUTHENTIK_USERS_JSON);
        if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping))
          throw new Error('Neplatné AUTHENTIK_USERS_JSON.');
        for (const [subject, username] of Object.entries(mapping)) {
          const result = await client.query(
            'UPDATE app_users SET authentik_sub=$1 WHERE username=$2 AND authentik_sub IS NULL',
            [subject, username],
          );
          if (!result.rowCount)
            console.warn(
              'Jedno původní propojení se nepřevedlo. Zkontrolujte účty ve Správě uživatelů.',
            );
        }
      }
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
