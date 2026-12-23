import { type ListView, listViewQuery, readListView } from "./admin-list";
import { contentPaths } from "./admin-navigation";
import { numbers } from "./admin-today";
import { happenedAt } from "./display-date";
import type { OfferKind, OfferState } from "./offers";

/** The day alone: "danas", "jučer", "12. 12.", then the whole date. */
export const happenedOn = (at: string, now: Date): string =>
  happenedAt(at, now).split(" u ")[0] as string;

const hubCounts = [
  "banners",
  "articles",
  "questions",
  "untranslated",
  "reels",
  "reviews",
  "offers",
  "posts",
  "mails",
] as const;
/** "Sadržaj" (src/server/admin/content.ts): where each part of the menu item stands now. */
export type ContentHub = Record<(typeof hubCounts)[number], number> & {
  site: EditedPage;
  home: EditedPage;
};
/** The landing page and the app's home: a waiting draft or published; null while as built. */
export type EditedPage = { draft: boolean; at: string } | null;
export function readContentHub(value: unknown): ContentHub {
  const hub = (value ?? {}) as ContentHub;
  numbers(hub, hubCounts);
  for (const page of [hub.site, hub.home])
    if (page !== null && Number.isNaN(Date.parse(page.at)))
      throw new Error("Invalid content state");
  return hub;
}

/** "Akcije": the discounts and gifts of every business that are used with a QR code (0102). */
export const offerFilters = { aktivne: "Aktivne", zavrsene: "Završene", sve: "Sve" } as const;
export type OfferFilter = keyof typeof offerFilters;
export const offerFilterIds = Object.keys(offerFilters) as OfferFilter[];

export const offersPerPage = 30;
export type OfferView = ListView<OfferFilter>;
export const readOfferView = (params: URLSearchParams): OfferView =>
  readListView(params, offerFilters, "aktivne");
export const offerViewQuery = (view: OfferView) => listViewQuery(view, "aktivne");
export function offerListPath(view: OfferView): string {
  const query = offerViewQuery(view);
  return `${contentPaths.offers}${query ? `?${query}` : ""}`;
}

export type OfferRow = {
  id: string;
  title: string;
  business: { id: string; title: string };
  kind: OfferKind;
  value: number | null;
  gift: string | null;
  /** Days on Sarajevo's calendar; one that the business ended early lasted until that day. */
  from: string;
  to: string;
  state: OfferState;
  uses: number;
  maxTotal: number | null;
};
export type OfferPage = { rows: OfferRow[]; counts: Record<OfferFilter, number> };
export function readOfferPage(value: unknown): OfferPage {
  const page = (value ?? {}) as OfferPage;
  numbers(page.counts, offerFilterIds);
  if (!Array.isArray(page.rows)) throw new Error("Invalid offers");
  return page;
}
