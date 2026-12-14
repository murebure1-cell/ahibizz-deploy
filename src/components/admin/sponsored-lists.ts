import { sponsoredBannersPath } from "../../lib/admin-navigation";
import { msg } from "../../lib/i18n/translate";

/** Sponzorisano's three lists (owner, 2026-12-11) and the word each has in the address. */
export type BannerList = "pending" | "approved" | "rejected";
export const bannerLists: readonly { id: BannerList; label: string; address: string }[] = [
  { id: "pending", label: msg("Čeka odobrenje"), address: "ceka" },
  { id: "approved", label: msg("Odobreni"), address: "odobreni" },
  { id: "rejected", label: msg("Odbijeni"), address: "odbijeni" },
];

/** The address of one list and page (0-based); the waiting one is the bare address. */
export function bannerListHref(list: BannerList, page = 0): string {
  if (list === "pending") return sponsoredBannersPath;
  const address = bannerLists.find((item) => item.id === list)?.address ?? "ceka";
  const query = new URLSearchParams({ stanje: address });
  if (page > 0) query.set("stranica", String(page + 1));
  return `${sponsoredBannersPath}?${query}`;
}

/** The list an address names; anything else is the waiting one. */
export function bannerListOf(address: unknown): BannerList {
  return bannerLists.find((item) => item.address === address)?.id ?? "pending";
}
