import { createHmac } from "node:crypto";
import {
  type AttemptRule,
  clearAttempts,
  countAttempt,
  pruneAttemptLimits,
  readAttempts,
} from "./attempt-limit";

type Queryable = {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

/**
 * Attempts per email address. Without a trusted client IP (AHIBIZZ_INGRESS_TRUST_CLIENT_IP off)
 * Better Auth's IP buckets fall back to one shared counter per path, and these per-address limits
 * keep guessing one account's password slow. With a trusted IP the sign-in rule counts per
 * address and visitor instead (signInPerAddress caps the address over all visitors), so a stranger
 * who knows the address cannot lock its owner out.
 */
export const emailRateRules: Readonly<Record<string, AttemptRule>> = {
  "/sign-in/email": { windowSeconds: 15 * 60, max: 8 },
  "/sign-up/email": { windowSeconds: 60 * 60, max: 3 },
  "/request-password-reset": { windowSeconds: 60 * 60, max: 3 },
  "/send-verification-email": { windowSeconds: 60 * 60, max: 3 },
};

/** All visitors together, with a trusted client IP: several addresses' worth of a full window. */
export const signInPerAddress: AttemptRule = { windowSeconds: 15 * 60, max: 40 };

export type EmailRateDecision = { allowed: true } | { allowed: false; retryAfter: number };
export type EmailRateLimiter = (
  path: string,
  email: unknown,
  clientIp?: string | null,
) => Promise<EmailRateDecision>;

/**
 * Counters live in auth_attempt_limit (see attempt-limit.ts) under their own key prefix. The key
 * holds an HMAC of the normalized address, never the address itself.
 */
export function createEmailRateLimiter(
  pool: Queryable,
  secret: string,
  now: () => number = Date.now,
): EmailRateLimiter {
  return async (path, email, clientIp) => {
    const rule = emailRateRules[path];
    const key = emailKey(secret, path, email);
    if (!rule || !key) return { allowed: true };
    const visitor = path === "/sign-in/email" ? visitorKey(secret, key, clientIp) : null;
    // A visitor's own window first: a refused attempt then never counts against the address.
    let decision: EmailRateDecision = visitor
      ? await countAttempt(pool, visitor, rule, now)
      : { allowed: true };
    if (decision.allowed)
      decision = await countAttempt(pool, key, visitor ? signInPerAddress : rule, now);
    // This is the busiest counter and runs on the pool, so old windows are cleared from here.
    if (Math.random() < 0.02) await pruneAttemptLimits(pool).catch(() => undefined);
    return decision;
  };
}

/**
 * What is left of an address's window for a path, after an attempt went through: how many more
 * it may make, and the seconds until the next one is allowed (0 while any are left).
 */
export function createEmailRateStatus(
  pool: Queryable,
  secret: string,
  now: () => number = Date.now,
) {
  return async (path: string, email: unknown) => {
    const rule = emailRateRules[path];
    const key = emailKey(secret, path, email);
    if (!rule || !key) return null;
    const { used, resetAfter } = await readAttempts(pool, key, rule, now);
    const remaining = rule.max - used;
    return { remaining, retryAfterSeconds: remaining > 0 ? 0 : resetAfter };
  };
}

function emailKey(secret: string, path: string, email: unknown): string | null {
  if (typeof email !== "string") return null;
  const address = email.trim().toLowerCase();
  if (!address || address.length > 254) return null;
  return `ahibizz-email:${path}:${createHmac("sha256", secret).update(address).digest("hex")}`;
}

function visitorKey(secret: string, key: string, clientIp: string | null | undefined) {
  if (!clientIp) return null;
  return `${key}:ip:${createHmac("sha256", secret).update(clientIp).digest("hex")}`;
}

/**
 * After a successful sign-in the visitor's counter starts afresh (and, without a trusted IP, the
 * address's), so the owner's own typing mistakes never add up to a lock-out later. The address's
 * counter over all visitors is kept: one success must not reset a guesser spread over many IPs.
 */
export function createEmailRateClearer(pool: Queryable, secret: string) {
  return async (path: string, email: unknown, clientIp?: string | null) => {
    const key = emailKey(secret, path, email);
    if (!key) return;
    const visitor = path === "/sign-in/email" ? visitorKey(secret, key, clientIp) : null;
    await clearAttempts(pool, visitor ?? key);
  };
}
