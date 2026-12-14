import {
  type AdminMenuItem,
  adminMailPath,
  adminMenuItem,
  adminSectionPath,
  appNewsPath,
  businessCategoryPath,
  businessImportPath,
  businessLocationBatchPath,
  contentPaths,
  homeBannerPath,
  homeFeaturedPath,
  inspectorsPath,
  investorApplicationsPath,
  mapPointsPath,
  moderationQueuePath,
  openingMailPath,
  preregistrationsPath,
  readAdminNavigation,
  reviewReportsPath,
  sponsoredBannersPath,
} from "./admin-navigation";
import type { NavigationDestination } from "./header-navigation";
import { msg } from "./i18n/translate";
import { issuedWarningsPath, moderationPaths } from "./moderation";

/**
 * The administration's and the content's navigation (docs/DEFINICIJA.md, part 8; the owner's
 * "6 ulaza" of 2026-12-12): Danas · Članovi · Djelatnosti · Sadržaj · Članarine i brojke · Alati,
 * as tabs along the top on a computer. On a phone the bar holds the first four and Meni, and
 * Članarine i brojke and Alati stand in Meni. `adminMenuItem` (admin-navigation.ts) says which
 * entry a section of /administracija lights; the groups below say it for every other page.
 */

export type AdminEntry = NavigationDestination & { id: AdminMenuItem };
export type AdminTabId = AdminMenuItem | "menu";

export const adminEntries: readonly AdminEntry[] = [
  { id: "today", href: adminSectionPath("today"), label: msg("Danas"), icon: "calendar" },
  { id: "members", href: adminSectionPath("accounts"), label: msg("Članovi"), icon: "people" },
  {
    id: "businesses",
    href: adminSectionPath("businesses"),
    label: msg("Djelatnosti"),
    icon: "shop",
  },
  { id: "content", href: contentPaths.home, label: msg("Sadržaj"), icon: "doc" },
  {
    id: "numbers",
    href: adminSectionPath("memberships"),
    label: msg("Članarine i brojke"),
    icon: "chart",
  },
  { id: "system", href: adminSectionPath("system"), label: msg("Alati"), icon: "sliders" },
];

/** The phone's bar: Danas, Članovi, Djelatnosti and Sadržaj; Meni follows them. */
export const adminTabs: readonly AdminEntry[] = adminEntries.slice(0, 4);
const barEntries = new Set<AdminMenuItem>(adminTabs.map((tab) => tab.id));

const under = (pathname: string, root: string) =>
  pathname === root || pathname.startsWith(`${root}/`);

/** The entry this address belongs to (a top tab on a computer), or null outside both areas. */
export function adminEntryCurrent(pathname: string, query: URLSearchParams): AdminMenuItem | null {
  if (pathname === "/administracija") return adminMenuItem(readAdminNavigation(query));
  const group = adminGroupOf(pathname, query)?.group;
  if (group) return group.entry;
  if (under(pathname, contentPaths.home)) return "content";
  return null;
}

/** The phone bar's item for this address: one of its four entries, or Meni for the rest. */
export function adminTabCurrent(pathname: string, query: URLSearchParams): AdminTabId | null {
  const entry = adminEntryCurrent(pathname, query);
  if (entry && barEntries.has(entry)) return entry;
  if (entry || under(pathname, "/administracija")) return "menu";
  return null;
}

export type AdminMenuGroup = { id: string; title: string; items: NavigationDestination[] };

/**
 * Meni on a phone: under each entry its places, then Članarine i brojke and Alati whole. An
 * address in the bar is not repeated here (docs/DEFINICIJA.md, part 8: one item, one place).
 */
export const adminMenuGroups: readonly AdminMenuGroup[] = [
  {
    id: "today",
    title: msg("Danas"),
    items: [
      { href: adminSectionPath("decisions"), label: msg("Odluke"), icon: "approve" },
      { href: adminSectionPath("alerts"), label: msg("Upozorenja"), icon: "bell" },
    ],
  },
  {
    id: "businesses",
    title: msg("Djelatnosti"),
    items: [
      { href: moderationQueuePath, label: msg("Opomene"), icon: "warning" },
      { href: issuedWarningsPath, label: msg("Izdate opomene"), icon: "warning" },
      { href: businessImportPath, label: msg("Uvoz prijava"), icon: "download" },
      { href: preregistrationsPath, label: msg("Pretprijave"), icon: "doc" },
      { href: businessLocationBatchPath, label: msg("Lokacije"), icon: "pin" },
    ],
  },
  {
    id: "content",
    title: msg("Sadržaj"),
    items: [
      { href: "/administracija/naslovna", label: msg("Naslovna"), icon: "home" },
      { href: homeBannerPath, label: msg("Reklamni baner"), icon: "layers" },
      { href: homeFeaturedPath, label: msg("Istaknute na početnoj"), icon: "star" },
      { href: sponsoredBannersPath, label: msg("Sponzorisano"), icon: "chart" },
      { href: contentPaths.articles, label: msg("Članci"), icon: "book" },
      { href: contentPaths.categories, label: msg("Kategorije"), icon: "grid" },
      { href: contentPaths.design, label: msg("Izgled"), icon: "sliders" },
      { href: "/administracija/objave", label: msg("Sadržaj korisnika"), icon: "play" },
      { href: appNewsPath, label: msg("Novosti u aplikaciji"), icon: "megaphone" },
    ],
  },
  {
    id: "numbers",
    title: msg("Članarine i brojke"),
    items: [
      { href: adminSectionPath("memberships"), label: msg("Članarine"), icon: "layers" },
      { href: adminSectionPath("statistics"), label: msg("Statistika"), icon: "chart" },
    ],
  },
  {
    id: "system",
    title: msg("Alati"),
    items: [
      { href: adminSectionPath("system"), label: msg("Sistem"), icon: "sliders" },
      { href: adminMailPath, label: msg("Email poruke"), icon: "mail" },
      { href: openingMailPath, label: msg("Email o otvaranju"), icon: "mail" },
      { href: inspectorsPath, label: msg("Inspektori"), icon: "shield" },
      { href: investorApplicationsPath, label: msg("Prijave investitora"), icon: "chart" },
      { href: "/administracija/zahtjevi", label: msg("Zahtjevi i prijave"), icon: "message" },
      { href: "/administracija/odvojena", label: msg("Odvojena administracija"), icon: "swap" },
      { href: businessCategoryPath, label: msg("Kategorije djelatnosti"), icon: "grid" },
      { href: mapPointsPath, label: msg("Tačke na mapi"), icon: "locate" },
    ],
  },
];

/** The one menu item this address is, for its mark in Meni. */
export function adminMenuCurrent(pathname: string, query: URLSearchParams): string | null {
  const here = `${pathname}${query.size ? `?${query}` : ""}`;
  for (const group of adminMenuGroups)
    for (const item of group.items) if (item.href === here) return item.href;
  for (const group of adminMenuGroups)
    for (const item of group.items)
      if (!item.href.includes("?") && pathname.startsWith(`${item.href}/`)) return item.href;
  return null;
}

/**
 * The administration's own counts, shared by its dashboard with the tabs while it is open: what
 * waits for a decision and how many alerts need attention. Elsewhere the tabs show none.
 */
export type AdminCounts = { decisions: number | null; alerts: number | null };
let counts: AdminCounts = { decisions: null, alerts: null };
const countListeners = new Set<() => void>();
export function shareAdminCounts(value: AdminCounts) {
  if (value.decisions === counts.decisions && value.alerts === counts.alerts) return;
  counts = value;
  for (const listener of countListeners) listener();
}
export function subscribeAdminCounts(listener: () => void) {
  countListeners.add(listener);
  return () => {
    countListeners.delete(listener);
  };
}
export const adminCountsShown = () => counts;
export const noAdminCounts: AdminCounts = { decisions: null, alerts: null };

/**
 * The groups of the prototype (fifth redesign): each page of a group carries the group's head
 * and its sub-tabs, as Airbnb's "Rezervacije" does, and lights its entry. `also` are the other
 * addresses of a sub-tab (the same list in another view), so it stays marked there; `count` names
 * the shared count shown beside it. A sub-tab may lead to another group of the same entry
 * (Djelatnosti → Opomene); that group stands earlier in the list, so its own pages are its.
 */
export type AdminSubTab = {
  href: string;
  label: string;
  also?: readonly string[];
  count?: keyof AdminCounts;
};
export type AdminGroup = {
  id: string;
  entry: AdminMenuItem;
  title: string;
  description: string;
  items: readonly AdminSubTab[];
  /** The group's own button beside its title, as in the prototype (Opomene: "Nova opomena"). */
  action?: NavigationDestination;
};
export const adminGroups: readonly AdminGroup[] = [
  {
    id: "today",
    entry: "today",
    title: msg("Danas"),
    description: msg("Šta čeka tebe, odluke na jednoj ploči i upozorenja."),
    items: [
      { href: adminSectionPath("today"), label: msg("Pregled") },
      { href: adminSectionPath("decisions"), label: msg("Odluke"), count: "decisions" },
      { href: adminSectionPath("alerts"), label: msg("Upozorenja"), count: "alerts" },
    ],
  },
  {
    id: "members",
    entry: "members",
    title: msg("Članovi"),
    description: msg("Svi nalozi na jednom mjestu, s karticom člana."),
    items: [
      {
        href: adminSectionPath("accounts"),
        label: msg("Članovi"),
        also: [adminSectionPath("approvalQueue")],
      },
    ],
  },
  {
    id: "warnings",
    entry: "businesses",
    title: msg("Opomene"),
    description: msg("Prijave, nalazi inspektora i opomene. Treća opomena suspenduje djelatnost."),
    items: [
      { href: moderationQueuePath, label: msg("Nalazi i prijave") },
      { href: issuedWarningsPath, label: msg("Izdate opomene") },
    ],
    action: { href: moderationPaths.newWarning, label: msg("Nova opomena"), icon: "plus" },
  },
  {
    id: "businesses",
    entry: "businesses",
    title: msg("Djelatnosti"),
    description: msg("Sve djelatnosti u jednoj listi, s karticom djelatnosti, opomenama i uvozom."),
    items: [
      {
        href: adminSectionPath("businesses"),
        label: msg("Sve djelatnosti"),
        also: [adminSectionPath("businessQueue")],
      },
      { href: moderationQueuePath, label: msg("Opomene") },
      { href: businessImportPath, label: msg("Uvoz prijava") },
      { href: preregistrationsPath, label: msg("Pretprijave") },
      { href: businessLocationBatchPath, label: msg("Lokacije") },
    ],
  },
  {
    id: "home",
    entry: "content",
    title: msg("Naslovna"),
    description: msg(
      "Ono što posjetilac vidi prvo: naslovni dio, baner, istaknute djelatnosti i Sponzorisano.",
    ),
    items: [
      { href: "/administracija/naslovna", label: msg("Uređivač naslovne") },
      { href: homeBannerPath, label: msg("Reklamni baner") },
      { href: homeFeaturedPath, label: msg("Istaknute na početnoj") },
      { href: sponsoredBannersPath, label: msg("Sponzorisano") },
    ],
  },
  {
    id: "community",
    entry: "content",
    title: msg("Sadržaj korisnika"),
    description: msg("Objave za mreže, Reels i recenzije koje su vlasnici prijavili."),
    items: [
      { href: "/administracija/objave", label: msg("Objave za mreže") },
      { href: "/administracija/reels", label: msg("Reels") },
      { href: reviewReportsPath, label: msg("Prijavljene recenzije") },
      { href: adminSectionPath("content"), label: msg("Reels i blog") },
      { href: adminSectionPath("reviews"), label: msg("Recenzije") },
    ],
  },
  {
    id: "content",
    entry: "content",
    title: msg("Sadržaj"),
    description: msg("Naslovna, članci, kategorije, izgled aplikacije i sadržaj korisnika."),
    items: [
      { href: contentPaths.home, label: msg("Početak") },
      { href: "/administracija/naslovna", label: msg("Naslovna") },
      { href: contentPaths.articles, label: msg("Članci") },
      { href: contentPaths.categories, label: msg("Kategorije") },
      { href: contentPaths.design, label: msg("Izgled") },
      { href: `${contentPaths.design}?prikaz=pregled`, label: msg("Pregled izgleda") },
      { href: "/pregled-naslovne", label: msg("Pregled naslovne") },
      { href: "/administracija/objave", label: msg("Sadržaj korisnika") },
      { href: appNewsPath, label: msg("Novosti u aplikaciji") },
    ],
  },
  {
    id: "numbers",
    entry: "numbers",
    title: msg("Članarine i brojke"),
    description: msg("Ko ima koju članarinu, i brojke iz baze za izabrani period."),
    items: [
      { href: adminSectionPath("memberships"), label: msg("Članarine") },
      { href: adminSectionPath("statistics"), label: msg("Statistika") },
    ],
  },
  {
    id: "mail",
    entry: "system",
    title: msg("Emailovi i otvaranje"),
    description: msg("Kako izgleda svaki email koji aplikacija šalje, i email o otvaranju."),
    items: [
      { href: adminMailPath, label: msg("Email poruke") },
      { href: openingMailPath, label: msg("Email o otvaranju") },
    ],
  },
  {
    id: "catalogue",
    entry: "system",
    title: msg("Katalog"),
    description: msg("Kategorije objavljenih djelatnosti i tačke na mapi."),
    items: [
      { href: businessCategoryPath, label: msg("Kategorije djelatnosti") },
      { href: mapPointsPath, label: msg("Tačke na mapi") },
    ],
  },
  {
    id: "system",
    entry: "system",
    title: msg("Alati"),
    description: msg("Emailovi, inspektori, investitori, zahtjevi i postavke aplikacije."),
    items: [
      { href: adminSectionPath("system"), label: msg("Sistem") },
      { href: adminMailPath, label: msg("Emailovi") },
      { href: inspectorsPath, label: msg("Inspektori") },
      { href: investorApplicationsPath, label: msg("Investitori") },
      { href: "/administracija/zahtjevi", label: msg("Zahtjevi i prijave") },
      { href: "/administracija/odvojena", label: msg("Odvojena administracija") },
      { href: businessCategoryPath, label: msg("Katalog") },
    ],
  },
];

function matches(href: string, pathname: string, query: URLSearchParams) {
  const [path, search] = href.split("?");
  if (search === undefined) return under(pathname, path ?? "");
  if (pathname !== path) return false;
  const wanted = new URLSearchParams(search);
  for (const [key, value] of wanted) if (query.getAll(key).join() !== value) return false;
  return true;
}

/** The group this address belongs to, with the sub-tab it is (null when it is none of them). */
export function adminGroupOf(
  pathname: string,
  query: URLSearchParams,
): { group: AdminGroup; current: string | null } | null {
  // The longest address that fits wins, so /sadrzaj/clanci is Članci and not Početak.
  let best: { group: AdminGroup; current: string; length: number } | null = null;
  for (const group of adminGroups)
    for (const item of group.items)
      for (const href of [item.href, ...(item.also ?? [])])
        if (matches(href, pathname, query) && (!best || href.length > best.length))
          best = { group, current: item.href, length: href.length };
  return best && { group: best.group, current: best.current };
}
