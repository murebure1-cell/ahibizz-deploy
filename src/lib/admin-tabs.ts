import {
  adminMailPath,
  adminSectionPath,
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

/**
 * The administration's and the content's navigation (docs/DEFINICIJA.md, part 8, fifth
 * redesign): tabs along the top on a computer and a bar along the bottom on a phone, Danas ·
 * Odobrenja · Opomene · Sadržaj · Meni, in place of the sidebar. Everything else stands in Meni,
 * so every place the sidebar and the overview led to stays one tap away.
 */
/** Izdate opomene (owner, 2026-12-11): every warning given, under Opomene. */
export const issuedWarningsPath = `${moderationQueuePath}/izdate`;

export type AdminTabId = "today" | "approvals" | "warnings" | "content" | "menu";
export type AdminTab = NavigationDestination & { id: Exclude<AdminTabId, "menu"> };

export const adminTabs: readonly AdminTab[] = [
  { id: "today", href: adminSectionPath("today"), label: msg("Danas"), icon: "calendar" },
  {
    id: "approvals",
    href: adminSectionPath("approvalQueue"),
    label: msg("Odobrenja"),
    icon: "approve",
  },
  { id: "warnings", href: moderationQueuePath, label: msg("Opomene"), icon: "warning" },
  { id: "content", href: contentPaths.home, label: msg("Sadržaj"), icon: "doc" },
];

/**
 * The computer's header has one tab more than the phone's bar, as in the prototype: Naslovna
 * (the home's editor, banner, featured and sponsored). On a phone it stands in Meni.
 */
export const homeTab: NavigationDestination & { id: "home" } = {
  id: "home",
  href: "/administracija/naslovna",
  label: msg("Naslovna"),
  icon: "home",
};
const homePages = [
  "/administracija/naslovna",
  homeBannerPath,
  homeFeaturedPath,
  sponsoredBannersPath,
];

/** Which of the header's tabs this address is: the bar's, or Naslovna for the home's pages. */
export function adminHeaderCurrent(
  pathname: string,
  query: URLSearchParams,
): AdminTabId | "home" | null {
  if (homePages.some((root) => under(pathname, root))) return "home";
  return adminTabCurrent(pathname, query);
}

export type AdminMenuGroup = { id: string; title: string; items: NavigationDestination[] };

/** Meni: the places under each tab, then the rest. A tab's own address is not repeated here. */
export const adminMenuGroups: readonly AdminMenuGroup[] = [
  {
    id: "approvals",
    title: msg("Odobrenja"),
    items: [
      { href: adminSectionPath("decisions"), label: msg("Sve odluke"), icon: "approve" },
      {
        href: adminSectionPath("businessQueue"),
        label: msg("Djelatnosti prije objave"),
        icon: "shop",
      },
      { href: adminSectionPath("accounts"), label: msg("Ljudi i djelatnosti"), icon: "people" },
      { href: "/administracija/zahtjevi", label: msg("Zahtjevi i prijave"), icon: "mail" },
      { href: preregistrationsPath, label: msg("Pretprijave"), icon: "doc" },
      { href: businessImportPath, label: msg("Uvoz prijava"), icon: "download" },
      { href: "/administracija/odvojena", label: msg("Odvojena administracija"), icon: "swap" },
    ],
  },
  {
    id: "warnings",
    title: msg("Opomene"),
    items: [
      { href: issuedWarningsPath, label: msg("Izdate opomene"), icon: "warning" },
      { href: inspectorsPath, label: msg("Inspektori"), icon: "shield" },
    ],
  },
  {
    id: "content",
    title: msg("Sadržaj"),
    items: [
      { href: contentPaths.articles, label: msg("Članci"), icon: "book" },
      { href: contentPaths.design, label: msg("Izgled početne"), icon: "sliders" },
      { href: contentPaths.categories, label: msg("Kategorije"), icon: "grid" },
    ],
  },
  {
    id: "community",
    title: msg("Sadržaj korisnika"),
    items: [
      { href: adminSectionPath("content"), label: msg("Reels i blog"), icon: "play" },
      { href: adminSectionPath("reviews"), label: msg("Recenzije"), icon: "star" },
      { href: "/administracija/reels", label: msg("Moderacija Reelsa"), icon: "play" },
      { href: reviewReportsPath, label: msg("Prijavljene recenzije"), icon: "block" },
      { href: "/administracija/objave", label: msg("Objave za mreže"), icon: "share" },
    ],
  },
  {
    id: "home",
    title: msg("Naslovna"),
    items: [
      { href: "/administracija/naslovna", label: msg("Uređivač naslovne"), icon: "home" },
      { href: homeBannerPath, label: msg("Reklamni baner"), icon: "layers" },
      { href: homeFeaturedPath, label: msg("Istaknute na početnoj"), icon: "star" },
      { href: sponsoredBannersPath, label: msg("Sponzorisano"), icon: "chart" },
    ],
  },
  {
    id: "catalogue",
    title: msg("Katalog"),
    items: [
      { href: businessCategoryPath, label: msg("Kategorije djelatnosti"), icon: "grid" },
      { href: businessLocationBatchPath, label: msg("Lokacije"), icon: "pin" },
      { href: mapPointsPath, label: msg("Tačke na mapi"), icon: "locate" },
    ],
  },
  {
    id: "platform",
    title: msg("Upravljanje"),
    items: [
      { href: adminSectionPath("memberships"), label: msg("Članarine"), icon: "layers" },
      { href: adminSectionPath("statistics"), label: msg("Statistika"), icon: "chart" },
      { href: adminSectionPath("alerts"), label: msg("Upozorenja"), icon: "bell" },
      { href: adminSectionPath("system"), label: msg("Sistem"), icon: "sliders" },
      { href: investorApplicationsPath, label: msg("Prijave investitora"), icon: "chart" },
      { href: adminMailPath, label: msg("Email poruke"), icon: "mail" },
      { href: openingMailPath, label: msg("Email o otvaranju"), icon: "mail" },
    ],
  },
];

const approvalPages = [
  "/administracija/zahtjevi",
  preregistrationsPath,
  businessImportPath,
  "/administracija/odvojena",
];
const under = (pathname: string, root: string) =>
  pathname === root || pathname.startsWith(`${root}/`);

/** Which tab this address belongs to; Meni holds every other page of the two areas. */
export function adminTabCurrent(pathname: string, query: URLSearchParams): AdminTabId | null {
  if (under(pathname, contentPaths.home)) return "content";
  if (pathname === "/administracija") {
    const section = readAdminNavigation(query);
    if (section === "today") return "today";
    if (["decisions", "approvalQueue", "businessQueue", "accounts", "businesses"].includes(section))
      return "approvals";
    return "menu";
  }
  if (under(pathname, moderationQueuePath) || under(pathname, inspectorsPath)) return "warnings";
  if (approvalPages.some((root) => under(pathname, root))) return "approvals";
  if (under(pathname, "/administracija")) return "menu";
  return null;
}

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
 * and its sub-tabs, as Airbnb's "Rezervacije" does. `also` are the other addresses of a sub-tab
 * (the same list in another view), so it stays marked there.
 */
export type AdminSubTab = { href: string; label: string; also?: readonly string[] };
export type AdminGroup = {
  id: string;
  title: string;
  description: string;
  items: readonly AdminSubTab[];
  /** The group's own button beside its title, as in the prototype (Opomene: "Nova opomena"). */
  action?: NavigationDestination;
};
export const adminGroups: readonly AdminGroup[] = [
  {
    id: "approvals",
    title: msg("Odobrenja"),
    description: msg("Nalozi, djelatnosti prije objave, zahtjevi i uvoz, na jednom mjestu."),
    items: [
      {
        href: adminSectionPath("approvalQueue"),
        label: msg("Nalozi"),
        also: [adminSectionPath("accounts")],
      },
      {
        href: adminSectionPath("businessQueue"),
        label: msg("Djelatnosti prije objave"),
        also: [adminSectionPath("businesses")],
      },
      { href: "/administracija/zahtjevi", label: msg("Zahtjevi i prijave") },
      { href: preregistrationsPath, label: msg("Pretprijave") },
      { href: businessImportPath, label: msg("Uvoz prijava") },
      { href: "/administracija/odvojena", label: msg("Odvojena administracija") },
    ],
  },
  {
    id: "warnings",
    title: msg("Opomene"),
    description: msg("Prijave, nalazi inspektora i opomene. Treća opomena suspenduje djelatnost."),
    items: [
      { href: moderationQueuePath, label: msg("Nalazi i prijave") },
      { href: issuedWarningsPath, label: msg("Izdate opomene") },
      { href: inspectorsPath, label: msg("Inspektori") },
    ],
    action: { href: `${moderationQueuePath}/nova`, label: msg("Nova opomena"), icon: "plus" },
  },
  {
    id: "home",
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
    id: "content",
    title: msg("Sadržaj"),
    description: msg("Blog, izgled aplikacije i kategorije djelatnosti."),
    items: [
      { href: contentPaths.home, label: msg("Početak") },
      { href: contentPaths.articles, label: msg("Članci") },
      { href: contentPaths.categories, label: msg("Kategorije") },
      { href: contentPaths.design, label: msg("Izgled") },
      { href: `${contentPaths.design}?prikaz=pregled`, label: msg("Pregled izgleda") },
      { href: "/pregled-naslovne", label: msg("Pregled naslovne") },
    ],
  },
  {
    id: "community",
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
    id: "catalogue",
    title: msg("Katalog"),
    description: msg("Kategorije objavljenih djelatnosti, adrese i tačke na mapi."),
    items: [
      { href: businessCategoryPath, label: msg("Kategorije djelatnosti") },
      { href: businessLocationBatchPath, label: msg("Lokacije") },
      { href: mapPointsPath, label: msg("Tačke na mapi") },
    ],
  },
  {
    id: "mail",
    title: msg("Emailovi i otvaranje"),
    description: msg("Kako izgleda svaki email koji aplikacija šalje, i email o otvaranju."),
    items: [
      { href: adminMailPath, label: msg("Email poruke") },
      { href: openingMailPath, label: msg("Email o otvaranju") },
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
