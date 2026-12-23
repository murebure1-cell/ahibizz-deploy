import type { PoolClient } from "pg";
import {
  type ContentHub,
  type OfferFilter,
  type OfferPage,
  type OfferRow,
  type OfferView,
  offersPerPage,
} from "../../lib/admin-content";
import { helpTopicIds } from "../../lib/help-center";
import { localToday } from "../admin-overview";
import { publicBusinessWhere } from "../directory/public-rule";
import { liveHomeBannerSql } from "../home-banner";
import { mailExamples } from "../mail/examples";
import { activePromotionSql } from "../promotions/read";
import { countLeftBehind } from "./texts";

type Query = Pick<PoolClient, "query">;

/** Where an offer `o` stands, as the business's own screen says it (src/server/offers/service.ts). */
const offerState = `CASE WHEN o.ended_at IS NOT NULL OR o.ends_on < ${localToday} THEN 'ended'
  WHEN o.starts_on > ${localToday} THEN 'upcoming' ELSE 'live' END`;
const offers = `business_offer o JOIN directory_business b ON b.id=o.business_id AND b.deleted_at IS NULL`;

/** A page with an editor: whether its draft waits, and when that was last changed or published. */
const editedPage = (key: string, publishedAt: string) => `
  SELECT draft, CASE WHEN draft THEN updated_at ELSE ${publishedAt} END AS at FROM (
    SELECT value, updated_at, value->'draft' IS DISTINCT FROM value->'published' AS draft
      FROM platform_settings WHERE key='${key}') page`;
const stands = (draft: boolean | null, at: Date | null) =>
  at && { draft: draft === true, at: at.toISOString() };

/** "Sadržaj": one read for the ends of all its rows. */
export async function readContent(client: Query): Promise<ContentHub> {
  const { rows } = await client.query<
    Omit<ContentHub, "site" | "home" | "questions" | "mails" | "untranslated"> & {
      siteDraft: boolean | null;
      siteAt: Date | null;
      homeDraft: boolean | null;
      homeAt: Date | null;
    }
  >(
    `SELECT site.draft AS "siteDraft", site.at AS "siteAt", home.draft AS "homeDraft", home.at AS "homeAt",
      (SELECT count(*)::int FROM (${liveHomeBannerSql}) ours)
        + (SELECT count(*)::int FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id
            WHERE b.id IN (SELECT business_id FROM promotion_order WHERE kind='banner' AND status='active')
              AND ${publicBusinessWhere} AND ${activePromotionSql("b", "banner")}) AS banners,
      (SELECT count(*)::int FROM blog_article WHERE published_at IS NOT NULL) AS articles,
      (SELECT count(*)::int FROM business_reel r JOIN directory_business b ON b.id=r.business_id
        WHERE r.status='pending' AND b.deleted_at IS NULL) AS reels,
      (SELECT count(*)::int FROM business_review) AS reviews,
      (SELECT count(*)::int FROM ${offers} WHERE ${offerState}='live') AS offers,
      (SELECT count(*)::int FROM social_post WHERE status='approved') AS posts
     FROM (SELECT 1) one
      LEFT JOIN (${editedPage("landing.editor", "(value->'history'->0->>'at')::timestamptz")}) site ON true
      LEFT JOIN (${editedPage("appearance.visual_design", "updated_at")}) home ON true`,
  );
  const row = rows[0];
  if (!row) throw new Error("admin_content_unavailable");
  const { siteDraft, siteAt, homeDraft, homeAt, ...rest } = row;
  return {
    ...rest,
    site: stands(siteDraft, siteAt),
    home: stands(homeDraft, homeAt),
    questions: helpTopicIds.length,
    untranslated: await countLeftBehind(client),
    mails: mailExamples.length,
  };
}

const filters: Record<OfferFilter, string> = {
  aktivne: `${offerState}='live'`,
  zavrsene: `${offerState}='ended'`,
  sve: "true",
};
/** Every offer, the newest first; one still ahead stands only under "Sve". */
export async function readOffers(client: Query, { show, page }: OfferView): Promise<OfferPage> {
  const { rows } = await client.query<
    Omit<OfferRow, "business"> & { businessId: string; businessTitle: string }
  >(
    `SELECT o.id, o.title, b.id AS "businessId", b.title AS "businessTitle", o.kind, o.value, o.gift,
            o.starts_on::text AS "from",
            GREATEST(o.starts_on, LEAST(o.ends_on, (o.ended_at AT TIME ZONE 'Europe/Sarajevo')::date))::text AS "to",
            ${offerState} AS state, o.max_total AS "maxTotal",
            COALESCE((SELECT sum(d.uses) FROM business_offer_daily d WHERE d.offer_id=o.id),0)::int AS uses
       FROM ${offers} WHERE ${filters[show]}
      ORDER BY o.created_at DESC, o.id LIMIT $1 OFFSET $2`,
    [offersPerPage, (page - 1) * offersPerPage],
  );
  const { rows: counts } = await client.query<Record<OfferFilter, number>>(
    `SELECT ${Object.entries(filters)
      .map(([id, where]) => `count(*) FILTER (WHERE ${where})::int AS "${id}"`)
      .join(", ")} FROM ${offers}`,
  );
  if (!counts[0]) throw new Error("admin_offers_unavailable");
  return {
    counts: counts[0],
    rows: rows.map(({ businessId, businessTitle, ...offer }) => ({
      ...offer,
      business: { id: businessId, title: businessTitle },
    })),
  };
}
