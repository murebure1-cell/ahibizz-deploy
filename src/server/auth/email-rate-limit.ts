import { createHmac } from "node:crypto";
import { type AttemptRule, clearAttempts, countAttempt, pruneAttemptLimits } from "./attempt-limit";

type Queryable = {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

/**
 * Attempts per email address, whatever the client IP. Production cannot trust a client IP yet
 * (AHIBIZZ_INGRESS_TRUST_CLIENT_IP is off), so Better Auth's IP buckets fall back to one shared
 * counter per path. These per-address limits keep guessing one account's password slow without
 * letting anyone lock everybody out.
 */
export const emailRateRules: Readonly<Record<string, AttemptRule>> = {
  "/sign-in/email": { windowSeconds: 15 * 60, max: 8 },
  "/sign-up/email": { windowSeconds: 60 * 60, max: 3 },
  "/request-password-reset": { windowSeconds: 60 * 60, max: 3 },
  "/send-verification-email": { windowSeconds: 60 * 60, max: 3 },
};

export type EmailRateDecision = { allowed: true } | { allowed: false; retryAfter: number };
export type EmailRateLimiter = (path: string, email: unknown) => Promise<EmailRateDecision>;

/**
 * Counters live in auth_attempt_limit (see attempt-limit.ts) under their own key prefix. The key
 * holds an HMAC of the normalized address, never the address itself.
 */
export function createEmailRateLimiter(
  pool: Queryable,
  secret: string,
  now: () => number = Date.now,
): EmailRateLimiter {
  return async (path, email) => {
    const rule = emailRateRules[path];
    const key = emailKey(secret, path, email);
    if (!rule || !key) return { allowed: true };
    const decision = await countAttempt(pool, key, rule, now);
    // This is the busiest counter and runs on the pool, so old windows are cleared from here.
    if (Math.random() < 0.02) await pruneAttemptLimits(pool).catch(() => undefined);
    return decision;
  };
}

function emailKey(secret: string, path: string, email: unknown): string | null {
  if (typeof email !== "string") return null;
  const address = email.trim().toLowerCase();
  if (!address || address.length > 254) return null;
  return `ahibizz-email:${path}:${createHmac("sha256", secret).update(address).digest("hex")}`;
}

/**
 * After a successful sign-in the address's counter starts afresh, so the owner's own typing
 * mistakes earlier in the window never add up to a lock-out later.
 * shortcut: someone who knows the address can still fill its window with wrong passwords; that
 * needs per-visitor limits, which wait for the ingress to pass the client IP.
 */
export function createEmailRateClearer(pool: Queryable, secret: string) {
  return async (path: string, email: unknown) => {
    const key = emailKey(secret, path, email);
    if (key) await clearAttempts(pool, key);
  };
}
