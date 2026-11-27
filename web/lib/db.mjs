import pg from 'pg';

export function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('Chybí DATABASE_URL.');
  if (!globalThis.__denikPool) {
    globalThis.__denikPool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 4,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
      application_name: 'provozni-denik-web',
    });
    globalThis.__denikPool.on('error', () => console.error('Databázové spojení bylo přerušeno.'));
  }
  return globalThis.__denikPool;
}

export async function transaction(pool, operation, readOnly = false) {
  const client = await pool.connect();
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
