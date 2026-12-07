/**
 * Ahi krediti (the owner's decision of 2026-12-07): sold in packs and paid by card through Dodo
 * as one-time payments, later spent on "Sponzorisano". 1 KM = 10 credits; the two larger packs
 * carry more. Credits do not expire and cannot be transferred or paid out, and they never grant
 * an identity or Halal badge.
 */
export const creditPackIds = ["small", "medium", "large"] as const;
export type CreditPackId = (typeof creditPackIds)[number];

export type CreditPack = {
  credits: number;
  /** In convertible marks (KM). */
  price: number;
  /** What the web checkout charges, in euro cents: a fixed number, never computed from KM. */
  chargeEurCents: number;
};

// The one place the packs are kept. Migration 0084 holds the same three rows in a CHECK of
// credit_order, and each pack has a one-time Dodo product at `chargeEurCents`.
const catalogue: Record<CreditPackId, CreditPack> = {
  small: { credits: 200, price: 20, chargeEurCents: 1023 },
  medium: { credits: 550, price: 50, chargeEurCents: 2556 },
  large: { credits: 1150, price: 100, chargeEurCents: 5113 },
};

export function isCreditPackId(value: unknown): value is CreditPackId {
  return typeof value === "string" && (creditPackIds as readonly string[]).includes(value);
}
export function creditPack(id: CreditPackId): CreditPack {
  return catalogue[id];
}
