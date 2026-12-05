import type { Pool } from "pg";
import { getAuthDatabasePool } from "../auth/service";
import { type BillingConfig, billingConfiguration } from "./config";
import { webhookBodyLimit } from "./signature";
import { receiveWebhook } from "./webhook";

/**
 * The HTTP side of billing. Every reply is uncached. With billing off (or in the Play edition)
 * every interface under /api/checkout answers 404 as if it were not there.
 */
function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/** The raw body, or null when it is larger than the limit. */
async function rawBody(request: Request, limit: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Dodo's webhook. It is authenticated by its signature alone: no session, no origin, and it
 * stays reachable while the app is closed.
 */
export function createWebhookHandler(
  service: () => { config: BillingConfig | null; pool: Pool | null },
  now: () => Date = () => new Date(),
) {
  return async (request: Request): Promise<Response> => {
    try {
      const { config, pool } = service();
      if (!config) return reply({ code: "NOT_FOUND" }, 404);
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const raw = await rawBody(request, webhookBodyLimit);
      if (!raw) return reply({ code: "REQUEST_TOO_LARGE" }, 413);
      if (!pool) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
      const result = await receiveWebhook({ pool, config }, request.headers, raw, now());
      return reply(result.body, result.status);
    } catch {
      return reply({ code: "BILLING_UNAVAILABLE" }, 503);
    }
  };
}

export const handleBillingWebhook = createWebhookHandler(() => {
  const config = billingConfiguration();
  // The database is not touched while billing is off.
  return { config, pool: config ? getAuthDatabasePool() : null };
});
