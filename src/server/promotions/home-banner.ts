import { type HomeBannerView, homeBannerDefaultCta } from "../../lib/home-banner";
import { billingMode } from "../billing/config";
import { getDatabase } from "../db";
import { publicBusinessWhere } from "../directory/public-rule";
import { shareReads } from "../shared-read";
import { sponsoredCapacity } from "./sponsored";

/**
 * "Baner na početnoj" bought with Ahi krediti (migration 0085): the approved banners that stand
 * now where the viewer is: up to five for the city, five for its country and five for the whole
 * world (0124, 0131), taking turns. They go in the home's sponsored place before the administration's
 * own banner (src/server/home-banner.ts), which stays as it was and knows nothing of this.
 * A test-mode banner is shown only while the server itself runs billing in test mode.
 */
export function liveSponsoredBannerSql(by: "place" | "id", blockViewer: boolean) {
  const test = billingMode() === "test" ? "" : "AND p.credit_mode <> 'test'";
  // The place is the city asked for, else the one of the viewer's profile; its country is the one
  // most businesses there have, else the profile's, else the home market.
  const here = `WITH asked AS (
      SELECT lower(coalesce(nullif(btrim($1::text),''), btrim(p.city), '')) AS city, p.country_code AS country
        FROM (SELECT 1) one LEFT JOIN personal_profile p ON p.user_id = $2::text
    ), here AS (
      SELECT a.city, coalesce((SELECT o.country_code FROM directory_business o
          WHERE o.status = 'published' AND o.deleted_at IS NULL AND o.country_code IS NOT NULL
            AND lower(btrim(o.city)) = a.city
          GROUP BY o.country_code ORDER BY count(*) DESC, 1 LIMIT 1), a.country, 'BA') AS country
        FROM asked a
    )`;
  return `${by === "place" ? here : ""} SELECT p.id, b.id AS "businessId", b.title, btrim(b.city) AS city, i.width, i.height,
      floor(extract(epoch FROM p.starts_at) * 1000)::bigint::text AS version
    FROM promotion_order p
    JOIN directory_business b ON b.id = p.business_id AND b.owner_user_id = p.owner_id
    JOIN auth_user u ON u.id = b.owner_user_id
    JOIN promotion_banner_image i ON i.order_id = p.id
    WHERE p.kind = 'banner' AND p.paid_credits IS NOT NULL AND p.status = 'active'
      AND p.starts_at <= now() AND p.ends_at > now() ${test} AND ${publicBusinessWhere}
      AND ${
        by === "place"
          ? "p.scope_key IN (SELECT unnest(ARRAY[city, '@country:' || country, '@world']) FROM here)"
          : "p.id = $1"
      }${
        blockViewer
          ? ` AND NOT EXISTS (SELECT 1 FROM people_block pb
          WHERE pb.actor_id = $2 AND pb.target_id = b.owner_user_id AND pb.blocked)`
          : ""
      }
    ORDER BY p.starts_at, p.id LIMIT ${by === "place" ? 3 * sponsoredCapacity.banner : 1}`;
}

export function sponsoredBannerImagePath(id: string, version: string) {
  return `/api/sponzorisano/${id}/slika?v=${version}`;
}

/** The credit-paid banners seen from this city now, one per business; [] if none. */
export async function readSponsoredBanners(
  city: string,
  blockViewer: string | null,
): Promise<HomeBannerView[]> {
  try {
    const db = shareReads(getDatabase());
    if (!db.configured()) return [];
    const { rows } = await db.query(liveSponsoredBannerSql("place", Boolean(blockViewer)), [
      city,
      blockViewer,
    ]);
    // A business that widened its reach holds two banners for a while: its newest is shown.
    const shown = new Map(
      (rows as { businessId: string }[]).map((row) => [row.businessId, row] as const),
    );
    return (
      [...shown.values()] as {
        id: string;
        businessId: string;
        title: string;
        city: string | null;
        width: number;
        height: number;
        version: string;
      }[]
    ).map((row) => ({
      id: row.id,
      title: row.title,
      subtitle: null,
      ctaLabel: homeBannerDefaultCta,
      href: `/djelatnosti/${row.businessId}`,
      external: false,
      businessName: null,
      businessCity: row.city,
      image: {
        src: sponsoredBannerImagePath(row.id, row.version),
        width: row.width,
        height: row.height,
      },
    }));
  } catch {
    return [];
  }
}

/** The banner whose turn it is: they take turns a minute each; null if there is none. */
export function sponsoredBannerTurn(banners: HomeBannerView[], now = Date.now()) {
  return banners[Math.floor(now / 60000) % banners.length] ?? null;
}

/** One of this city's banners now; null if there is none. */
export async function readSponsoredBanner(
  city: string,
  blockViewer: string | null,
): Promise<HomeBannerView | null> {
  return sponsoredBannerTurn(await readSponsoredBanners(city, blockViewer));
}

/** The picture of a banner that stands now; any other is not served to the public. */
export async function readSponsoredBannerImage(id: string): Promise<Buffer | null> {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return null;
  const db = getDatabase();
  if (!db.configured()) return null;
  const { rows } = await db.query(
    `SELECT i.bytes FROM (${liveSponsoredBannerSql("id", false)}) l JOIN promotion_banner_image i ON i.order_id = l.id`,
    [id.toLowerCase()],
  );
  return (rows[0] as { bytes: Buffer } | undefined)?.bytes ?? null;
}
