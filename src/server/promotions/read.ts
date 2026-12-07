import { billingMode } from "../billing/config";

// The bank-transfer purchase flow was removed on 2026-11-25; since 2026-12-07 a place is bought
// with Ahi krediti (migration 0085). Both kinds of row count the same once active and in time.
// A credit-paid place bought in test mode counts only while the server runs billing in test mode.
const kinds = ["home", "category", "nearby", "banner"] as const;
export type PromotionKind = (typeof kinds)[number];

export function activePromotionSql(alias: string, kind: PromotionKind) {
  if (!/^[a-z][a-z0-9_]*$/.test(alias) || !kinds.includes(kind))
    throw new Error("Invalid promotion query");
  // A banner stands in a city of its own choosing (0085) or everywhere ('*', 0054).
  const scope =
    kind === "nearby"
      ? `AND promotion.scope_key=lower(btrim(${alias}.city))`
      : kind === "category"
        ? `AND promotion.scope_key=${alias}.category_id::text`
        : kind === "home"
          ? "AND promotion.scope_key='*'"
          : "";
  const test = billingMode() === "test" ? "" : "AND promotion.credit_mode IS DISTINCT FROM 'test'";
  return `EXISTS(SELECT 1 FROM promotion_order promotion WHERE promotion.business_id=${alias}.id AND promotion.owner_id=${alias}.owner_user_id
    AND promotion.kind='${kind}' AND promotion.status='active' AND promotion.starts_at<=now() AND promotion.ends_at>now()
    ${scope} ${test})`;
}
