import { billingMode } from "../billing/config";

// The bank-transfer purchase flow was removed on 2026-11-25; since 2026-12-07 a place is bought
// with Ahi krediti (migration 0085). Both kinds of row count the same once active and in time.
// A credit-paid place bought in test mode counts only while the server runs billing in test mode.
const kinds = ["home", "category", "nearby", "banner"] as const;
export type PromotionKind = (typeof kinds)[number];

/** Where a viewer without a chosen city looks from: the profile's country, else the home market. */
export const viewerCountrySql = (viewer: string | null) =>
  viewer
    ? `coalesce((SELECT vp.country_code FROM personal_profile vp WHERE vp.user_id=${viewer}), 'BA')`
    : "'BA'";

/**
 * `country` (SQL) narrows "Prvi u kategoriji" to what a viewer with no chosen city sees: places
 * bought for the world and for that country (0131). In a list of one city every reach counts.
 */
export function activePromotionSql(alias: string, kind: PromotionKind, country?: string) {
  if (!/^[a-z][a-z0-9_]*$/.test(alias) || !kinds.includes(kind))
    throw new Error("Invalid promotion query");
  // A banner stands in a city of its own choosing (0085) or everywhere ('*', 0054).
  const scope =
    kind === "nearby"
      ? `AND promotion.scope_key=lower(btrim(${alias}.city))`
      : kind === "category"
        ? country
          ? `AND promotion.scope_key IN (${alias}.category_id::text, ${alias}.category_id::text || '@country:' || ${country})`
          : `AND split_part(promotion.scope_key,'@',1)=${alias}.category_id::text`
        : kind === "home"
          ? "AND promotion.scope_key='*'"
          : "";
  return `EXISTS(SELECT 1 ${standing(alias, kind)} ${scope})`;
}

function standing(alias: string, kind: PromotionKind) {
  const test = billingMode() === "test" ? "" : "AND promotion.credit_mode IS DISTINCT FROM 'test'";
  return `FROM promotion_order promotion WHERE promotion.business_id=${alias}.id AND promotion.owner_id=${alias}.owner_user_id
    AND promotion.kind='${kind}' AND promotion.status='active' AND promotion.starts_at<=now() AND promotion.ends_at>now() ${test}`;
}

/**
 * The paid places a business holds now, for the app, which reads the whole directory once and
 * orders it itself: `{ home, nearby, category: "city" | "country" | "world" }`, null without any.
 */
export function placedSql(alias: string) {
  const held = (kind: "home" | "nearby") =>
    `CASE WHEN ${activePromotionSql(alias, kind)} THEN true END`;
  const reach = "split_part(split_part(promotion.scope_key,'@',2),':',1)";
  return `nullif(jsonb_strip_nulls(jsonb_build_object('home', ${held("home")}, 'nearby', ${held("nearby")},
    'category', (SELECT coalesce(nullif(${reach},''),'world') ${standing(alias, "category")}
      ORDER BY array_position(ARRAY['','country','city'], ${reach}) LIMIT 1))), '{}'::jsonb)`;
}
