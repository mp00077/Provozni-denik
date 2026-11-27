import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

export async function testDatabase(withSchema = true) {
  const db = new PGlite();
  await db.waitReady;
  if (withSchema)
    await db.exec(
      await readFile(new URL('../db/migrations/001_initial.sql', import.meta.url), 'utf8'),
    );
  let queue = Promise.resolve();
  async function query(sql, values) {
    const result = values ? await db.query(sql, values) : (await db.exec(sql)).at(-1);
    return {
      rows: result?.rows || [],
      rowCount: result?.rows?.length || result?.affectedRows || 0,
    };
  }
  return {
    db,
    query,
    async connect() {
      const previous = queue;
      let release;
      queue = new Promise((resolve) => {
        release = resolve;
      });
      await previous;
      return { query, release };
    },
    async end() {
      await db.close();
    },
  };
}
