import { getPool } from '../lib/db.mjs';
import { importDesktop } from '../lib/import-desktop.mjs';

const filename = process.argv[2];
if (!filename) throw new Error('Použití: npm run db:import-sqlite -- /cesta/k/denik.sqlite3');
const pool = getPool();
try {
  const result = await importDesktop(pool, filename);
  console.log(`Importováno návštěv: ${result.visits}, auditních událostí: ${result.events}.`);
} finally {
  await pool.end();
}
