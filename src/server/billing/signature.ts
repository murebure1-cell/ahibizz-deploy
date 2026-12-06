import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The Standard Webhooks signature Dodo sends with every event
 * (https://docs.dodopayments.com/developer-resources/webhooks): HMAC-SHA256 over
 * `id.timestamp.` followed by the raw body, keyed with the base64-decoded secret.
 */
export const webhookBodyLimit = 131072;
export const webhookTolerance = 300;

export type WebhookHeaders = { id: string; timestamp: string; signature: string };
export type SignatureResult =
  | { ok: true; id: string }
  | { ok: false; status: 400; code: "WEBHOOK_INVALID" }
  | { ok: false; status: 401; code: "WEBHOOK_SIGNATURE" };

const invalid = { ok: false, status: 400, code: "WEBHOOK_INVALID" } as const;
const unsigned = { ok: false, status: 401, code: "WEBHOOK_SIGNATURE" } as const;

export function webhookSignature(
  secret: string,
  id: string,
  timestamp: string,
  raw: Uint8Array,
): Buffer {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return createHmac("sha256", key).update(`${id}.${timestamp}.`).update(raw).digest();
}

/** Checks the three headers and the signature; the body is not parsed here. */
export function verifyWebhook(
  secret: string,
  headers: Headers,
  raw: Uint8Array,
  now: number = Date.now(),
): SignatureResult {
  const id = headers.get("webhook-id") ?? "";
  const timestamp = headers.get("webhook-timestamp") ?? "";
  const signature = headers.get("webhook-signature") ?? "";
  if (
    !/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
    !/^[0-9]{10,12}$/.test(timestamp) ||
    !signature ||
    signature.length > 2000 ||
    Math.abs(Math.floor(now / 1000) - Number(timestamp)) > webhookTolerance
  )
    return invalid;
  const expected = webhookSignature(secret, id, timestamp, raw);
  for (const entry of signature.split(" ")) {
    if (!entry.startsWith("v1,")) continue;
    const given = Buffer.from(entry.slice(3), "base64");
    if (given.length === expected.length && timingSafeEqual(given, expected))
      return { ok: true, id };
  }
  return unsigned;
}
