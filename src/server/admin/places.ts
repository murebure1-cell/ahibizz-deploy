import type { PoolClient } from "pg";
import { attentionRules } from "../../lib/admin-home";
import { countryLabel } from "../../lib/people";
import { reachNames, type SponsoredKind, sponsoredNames } from "../../lib/sponsored";
import { billingMode } from "../billing/config";
import { reachOf } from "../promotions/sponsored";

/** A paid place that stands now, as "Plaćena mjesta" lists it. */
export type ActivePlace = {
  id: string;
  name: string;
  /** Only for "Prvi u kategoriji": which one. */
  category: string | null;
  business: { id: string; title: string };
  owner: { id: string; name: string };
  reach: string;
  endsAt: string;
  /** It ends this week, as Danas counts it. */
  soon: boolean;
};
/**
 * All of them, the one that ends first on top.
 * shortcut: at most 500 at once, a pager when more than that are sold.
 */
export async function readActivePlaces(client: Pick<PoolClient, "query">): Promise<ActivePlace[]> {
  const { rows } = await client.query<{
    id: string;
    kind: SponsoredKind;
    scopeKey: string;
    city: string;
    category: string | null;
    businessId: string;
    title: string;
    ownerId: string;
    ownerName: string;
    endsAt: Date;
    soon: boolean;
  }>(
    `SELECT p.id, p.kind, p.scope_key AS "scopeKey",
            initcap(regexp_replace(p.scope_key,'^.*@city:','')) AS city,
            c.name AS category,
            b.id AS "businessId", b.title,
            u.id AS "ownerId", u.name AS "ownerName", p.ends_at AS "endsAt",
            p.ends_at <= now() + make_interval(days => $1) AS soon
       FROM promotion_order p
       JOIN directory_business b ON b.id=p.business_id AND b.deleted_at IS NULL
       JOIN auth_user u ON u.id=b.owner_user_id AND u.erased_at IS NULL
       LEFT JOIN directory_category c ON p.kind='category' AND c.id::text=split_part(p.scope_key,'@',1)
      WHERE p.status='active' AND p.ends_at > now()
        -- One bought with test credits stands only while billing is a test (promotions/read.ts).
        AND (p.credit_mode IS DISTINCT FROM 'test' OR $2)
      ORDER BY p.ends_at, p.id LIMIT 500`,
    [attentionRules.promotionDays, billingMode() === "test"],
  );
  return rows.map((row) => {
    const reach = reachOf(row.kind, row.scopeKey);
    return {
      id: row.id,
      name: sponsoredNames[row.kind],
      category: row.category,
      business: { id: row.businessId, title: row.title },
      owner: { id: row.ownerId, name: row.ownerName },
      reach:
        reach === "country"
          ? countryLabel(row.scopeKey.split("country:")[1])
          : reach === "city" || row.kind === "nearby"
            ? row.city
            : row.kind === "home"
              ? "Sve pretrage"
              : reachNames.world,
      endsAt: row.endsAt.toISOString(),
      soon: row.soon,
    };
  });
}
