import { Pool, type PoolClient } from 'pg';

export function createPool(connectionString: string, max = 20): Pool {
  // PgBouncer transaction pools (including Neon's pooled endpoint) reject
  // session startup options. TIMESTAMPTZ values and ISO timestamps remain UTC.
  return new Pool({ connectionString, max });
}

export async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
