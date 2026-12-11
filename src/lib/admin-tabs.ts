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
export type AdminTabId = "today" | "approvals" | "warnings" | "content" | "menu";
export type AdminTab = NavigationDestination & { id: Exclude<AdminTabId, "menu"> };

export const adminTabs: readonly AdminTab[] = [
  { id: "today", href: adminSectionPath("today"), label: msg("Danas"), icon: "calendar" },
  {
    id: "approvals",
    href: adminSectionPath("decisions"),
    label: msg("Odobrenja"),
    icon: "approve",
  },
  { id: "warnings", href: moderationQueuePath, label: msg("Opomene"), icon: "warning" },
  { id: "content", href: contentPaths.home, label: msg("Sadržaj"), icon: "doc" },
];

export type AdminMenuGroup = { id: string; title: string; items: NavigationDestination[] };

/** Meni: the places under each tab, then the rest. A tab's own address is not repeated here. */
export const adminMenuGroups: readonly AdminMenuGroup[] = [
  {
    id: "approvals",
    title: msg("Odobrenja"),
    items: [
      { href: adminSectionPath("approvalQueue"), label: msg("Nalozi za odobrenje"), icon: "user" },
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
    items: [{ href: inspectorsPath, label: msg("Inspektori"), icon: "shield" }],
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
