import type { Pool, PoolClient } from "pg";

/**
 * One unit of work: everything `body` writes is kept together or not at all. It waits for a row
 * another request holds, and for a statement, only as long as `limits` say, so one stuck request
 * does not keep one of the few connections. A connection that could not roll back is closed
 * instead of being handed to the next request.
 */
export async function inTransaction<T>(
  pool: Pool,
  body: (client: PoolClient) => Promise<T>,
  limits: { lock: string; statement: string } = { lock: "1s", statement: "2s" },
): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await client.query(`SET LOCAL lock_timeout = '${limits.lock}'`);
    await client.query(`SET LOCAL statement_timeout = '${limits.statement}'`);
    const result = await body(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      discard = true;
    });
    throw error;
  } finally {
    client.release(discard);
  }
}
