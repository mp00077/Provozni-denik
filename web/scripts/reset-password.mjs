import { createInterface } from 'node:readline';
import { getPool } from '../lib/db.mjs';
import { createAccounts } from '../lib/accounts.mjs';
const name = process.argv[2];
if (!name) throw new Error('Použití: npm run user:reset-password -- UZIVATELSKE_JMENO');
const prompt = createInterface({ input: process.stdin, output: process.stdout });
process.stdout.write('Nové heslo (nejméně 12 znaků): ');
if (process.stdin.isTTY) prompt._writeToOutput = () => {};
const password = await new Promise((resolve) => prompt.once('line', resolve));
prompt.close();
const pool = getPool();
try {
  await createAccounts(pool).resetPassword(name, password);
  console.log('\nHeslo bylo změněno, staré relace byly zneplatněny.');
} finally {
  await pool.end();
}
