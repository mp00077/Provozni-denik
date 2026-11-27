import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';

export async function testDatabase(withSchema = true) {
  const db = new PGlite();
  await db.waitReady;
  if (withSchema) {
    const directory = new URL('../db/migrations/', import.meta.url);
    for (const file of (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(file, directory), 'utf8'));
  }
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
