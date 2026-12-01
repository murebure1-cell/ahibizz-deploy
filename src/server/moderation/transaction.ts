import type { Pool, PoolClient } from "pg";
import { AccountAccessError } from "../auth/accounts";
import { RasterImageError } from "../media/normalize-image";
import { ModerationError } from "./validation";

/**
 * A database refusal is answered with a code only when its message or constraint is one of these
 * names (migration 0071); anything else is 503 MODERATION_UNAVAILABLE and names no detail.
 */
const knownRefusals: Record<string, [number, string]> = {
  inspector_account_invalid: [409, "INSPECTOR_ACCOUNT_INVALID"],
  inspection_invalid: [409, "INSPECTOR_UNAVAILABLE"],
  inspection_invalid_change: [409, "TASK_CHANGED"],
  inspection_image_frozen: [409, "TASK_CHANGED"],
  business_warning_invalid: [409, "WARNING_CONFLICT"],
  business_warning_immutable: [409, "WARNING_CONFLICT"],
  business_warning_business_id_sequence_key: [409, "WARNING_CONFLICT"],
  directory_business_suspended_hidden: [409, "BUSINESS_SUSPENDED"],
  inspection_report_active: [409, "REPORT_CHANGED"],
  // An owner's report of a review (migration 0072): one open per review, one per request key.
  business_review_report_active: [409, "REPORT_EXISTS"],
  business_review_report_request_id_key: [409, "IDEMPOTENCY_CONFLICT"],
};

export function moderationFailure(error: unknown): ModerationError | AccountAccessError {
  if (error instanceof ModerationError || error instanceof AccountAccessError) return error;
  if (error instanceof RasterImageError) return new ModerationError(error.status, error.code);
  if (error && typeof error === "object") {
    const { message, constraint } = error as { message?: unknown; constraint?: unknown };
    for (const name of [constraint, message]) {
      if (typeof name === "string" && Object.hasOwn(knownRefusals, name)) {
        const [status, code] = knownRefusals[name] as [number, string];
        return new ModerationError(status, code);
      }
    }
  }
  return new ModerationError(503, "MODERATION_UNAVAILABLE");
}

/** One READ COMMITTED transaction with short lock and statement limits, as every write here. */
export async function moderationTransaction<T>(
  pool: Pool,
  body: (client: PoolClient) => Promise<T>,
): Promise<T> {
  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch {
    throw new ModerationError(503, "MODERATION_UNAVAILABLE");
  }
  let begun = false;
  let discard = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    begun = true;
    await client.query("SET LOCAL lock_timeout = '1s'");
    await client.query("SET LOCAL statement_timeout = '2s'");
    const result = await body(client);
    await client.query("COMMIT");
    begun = false;
    return result;
  } catch (error) {
    if (begun) {
      try {
        await client.query("ROLLBACK");
      } catch {
        discard = true;
      }
    }
    throw moderationFailure(error);
  } finally {
    client.release(discard);
  }
}
