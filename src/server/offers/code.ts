import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/**
 * The code on the counter screen (docs/RAST.md, section 3): it changes every 30 seconds and is
 * accepted for the window shown and the one before, so at most 60 seconds. A photographed code
 * is useless at home a minute later. The token carries the offer and the window; the signature
 * comes from the offer's own key (business_offer.code_key), which never leaves the server.
 */
export const codeWindowMs = 30_000;

const uuidHex = /^[0-9a-f]{32}$/;
const tokenShape = /^([0-9a-f]{32})\.([0-9a-z]{1,10})\.([A-Za-z0-9_-]{12})$/;

export function newCodeKey(): Buffer {
  return randomBytes(32);
}

function signature(key: Buffer, offerHex: string, window: number): string {
  return createHmac("sha256", key)
    .update(`${offerHex}.${window}`)
    .digest()
    .subarray(0, 9)
    .toString("base64url");
}

const hexOf = (offerId: string) => offerId.replaceAll("-", "").toLowerCase();
const idOf = (hex: string) =>
  `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

/** The token for the window at `now`, and how many seconds until the next one. */
export function counterToken(offerId: string, key: Buffer, now = Date.now()) {
  const window = Math.floor(now / codeWindowMs);
  const hex = hexOf(offerId);
  if (!uuidHex.test(hex)) throw new Error("invalid_offer_id");
  return {
    token: `${hex}.${window.toString(36)}.${signature(key, hex, window)}`,
    secondsLeft: Math.ceil(((window + 1) * codeWindowMs - now) / 1000),
  };
}

/** The offer a token names, before its key is read; null for anything that is not a token. */
export function tokenOffer(token: string): string | null {
  const match = tokenShape.exec(token);
  return match ? idOf(match[1] as string) : null;
}

/** Whether the token was signed with this key for the current or the previous window. */
export function tokenFresh(token: string, key: Buffer, now = Date.now()): boolean {
  const match = tokenShape.exec(token);
  if (!match) return false;
  const window = Number.parseInt(match[2] as string, 36);
  const current = Math.floor(now / codeWindowMs);
  if (window !== current && window !== current - 1) return false;
  const expected = Buffer.from(signature(key, match[1] as string, window));
  const given = Buffer.from(match[3] as string);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// No 0/O, 1/I: the cashier reads it off a phone.
const checkAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCheckCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) code += checkAlphabet[randomInt(checkAlphabet.length)];
  return code;
}

/**
 * The one-time code of "Popust na kasi": random, valid two minutes and once. Only its SHA-256 is
 * stored, so the database alone cannot make a valid code.
 */
const discountShape = /^d\.[A-Za-z0-9_-]{22}$/;
export function newDiscountToken(): { token: string; hash: Buffer } {
  const token = `d.${randomBytes(16).toString("base64url")}`;
  return { token, hash: createHash("sha256").update(token).digest() };
}
/** The stored hash a scanned counter code would have; null for anything that is not one. */
export function discountTokenHash(token: string): Buffer | null {
  return discountShape.test(token) ? createHash("sha256").update(token).digest() : null;
}

/**
 * The buyer's pass (board Akcija-qr; migration 0116): the same kind of one-time code as above,
 * shown by the buyer and scanned by the seller. Only its SHA-256 is stored.
 */
export const passSeconds = 120;
const passShape = /^p\.[A-Za-z0-9_-]{22}$/;
export function newPassToken(): { token: string; hash: Buffer } {
  const token = `p.${randomBytes(16).toString("base64url")}`;
  return { token, hash: createHash("sha256").update(token).digest() };
}
/** The stored hash a scanned pass would have; null for anything that is not one. */
export function passTokenHash(token: string): Buffer | null {
  return passShape.test(token) ? createHash("sha256").update(token).digest() : null;
}
/** The four digits the seller types when the camera will not read the QR. */
export const passCodeShape = /^[0-9]{4}$/;
export function newPassCode(): string {
  return String(randomInt(10_000)).padStart(4, "0");
}
/** "Pekara Zrno" → "ZRNO": the last word of the business title, for showing beside the digits. */
export function passLabel(businessTitle: string): string {
  const words = businessTitle.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return Array.from((words[words.length - 1] ?? "").toUpperCase())
    .slice(0, 8)
    .join("");
}
/** What the buyer's screen shows: used wins, then a pass replaced by a newer one or out of time. */
export function passState(
  pass: { usedAt: Date | null; endedAt: Date | null; expiresAt: Date },
  now = Date.now(),
): "waiting" | "used" | "expired" {
  if (pass.usedAt) return "used";
  return pass.endedAt || pass.expiresAt.getTime() <= now ? "expired" : "waiting";
}
