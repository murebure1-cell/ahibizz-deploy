import type { IconName } from "../components/Icon";
import { accountSectionPath } from "./account-return";
import { accountShortcuts } from "./account-shortcuts";
import { hostMenuQuery, menuPath } from "./app-menu";
import { type CalendarTarget, ownerCalendarPath, readCalendarTarget } from "./business-today";
import { homePath } from "./front-page";
import type { HeaderAccess } from "./header-access";
import { msg } from "./i18n/translate";

export type NavigationDestination = { href: string; label: string; icon: IconName };

/**
 * One navigation model (docs/DEFINICIJA.md, part 8, the fifth redesign of 2026-12-11): the
 * phone's bar, the owner's bar and the computer's header use these addresses. The bar is
 * Airbnb's: Istraži, Sačuvano, Termini, Poruke, Profil; the floating dock and "Objavi" are gone.
 */
export const navigation = {
  // "/" shows a guest the landing page, so Istraži leads to the directory home's own address.
  home: homePath,
  search: "/pretraga",
  map: "/mapa",
  reels: "/reels",
  people: "/ljudi",
  blog: "/blog",
  saved: accountShortcuts.saved,
  appointments: accountShortcuts.appointments,
  messages: accountSectionPath("messages"),
  account: "/nalog",
  notifications: accountShortcuts.notifications,
  settings: accountSectionPath("settings"),
  // The owner's mode (Airbnb's hosting): its screens are built later, so for now each tab
  // opens the part of the account that already does that work.
  today: accountSectionPath("overview"),
  businesses: accountShortcuts.businesses,
  newBusiness: accountShortcuts.newBusiness,
  manageReels: accountShortcuts.manageReels,
  analytics: "/nalog/analitika",
  hostMenu: `${menuPath}?${hostMenuQuery}`,
  administration: "/administracija",
  content: "/sadrzaj",
} as const;

export type NavigationMode = "user" | "host";
export type TabId =
  | "explore"
  | "saved"
  | "appointments"
  | "messages"
  | "profile"
  | "today"
  | "calendar"
  | "businesses"
  | "hostMenu";
export type TabDestination = NavigationDestination & { id: TabId };

/** The phone's bar for everyone, the guest too: the four with an account lead a guest to sign in. */
export const userTabs: readonly TabDestination[] = [
  { id: "explore", href: navigation.home, label: msg("Istraži"), icon: "search" },
  { id: "saved", href: navigation.saved, label: msg("Sačuvano"), icon: "heart" },
  { id: "appointments", href: navigation.appointments, label: msg("Termini"), icon: "calendar" },
  { id: "messages", href: navigation.messages, label: msg("Poruke"), icon: "message" },
  { id: "profile", href: navigation.account, label: msg("Profil"), icon: "user" },
];

/**
 * The owner's bar. A calendar belongs to one business, so Kalendar opens the calendar of the
 * business chosen under "Danas u mojoj djelatnosti" once it is known, and Danas until then.
 */
export function hostTabs(calendar: CalendarTarget | null = null): TabDestination[] {
  return [
    { id: "today", href: navigation.today, label: msg("Danas"), icon: "clipboard" },
    {
      id: "calendar",
      href: calendar ? ownerCalendarPath(calendar) : navigation.today,
      label: msg("Kalendar"),
      icon: "calendar",
    },
    { id: "businesses", href: navigation.businesses, label: msg("Djelatnosti"), icon: "shop" },
    { id: "messages", href: navigation.messages, label: msg("Poruke"), icon: "message" },
    { id: "hostMenu", href: navigation.hostMenu, label: msg("Meni"), icon: "menu" },
  ];
}

/** Each tab's mode; Poruke is in both bars and keeps the mode the person was last in. */
const tabModes: Record<TabId, NavigationMode | null> = {
  explore: "user",
  saved: "user",
  appointments: "user",
  messages: null,
  profile: "user",
  today: "host",
  calendar: "host",
  businesses: "host",
  hostMenu: "host",
};
export function tabMode(tab: TabId | null): NavigationMode | null {
  return tab ? tabModes[tab] : null;
}

/**
 * Which tab this address is the root of, or null. The bar is seen on these roots only; a
 * business, a step-by-step flow (adding a business) and every other screen pushed over a root
 * go without it, as in the prototype.
 */
export function tabRoot(pathname: string, query: URLSearchParams): TabId | null {
  if (pathname === "/" || pathname === homePath || pathname === navigation.search) return "explore";
  // The map covers the page; its streets, the map side of search, keep the bar.
  if (pathname === navigation.map && (query.has("grad") || query.has("djelatnost")))
    return "explore";
  if (pathname === accountShortcuts.savedSearches) return "saved";
  if (pathname === navigation.blog)
    return query.size === 1 && query.get("sacuvano") === "1" ? "saved" : null;
  if (pathname === menuPath)
    return query.size === 1 && query.get("nacin") === "vlasnik" ? "hostMenu" : null;
  if (pathname !== navigation.account) return null;
  if (query.size === 0) return "profile";
  if (readCalendarTarget(query)) return "calendar";
  const sections = query.getAll("odjeljak");
  if (sections.length !== 1) return null;
  const only = query.size === 1;
  switch (sections[0]) {
    case "pregled":
      return only ? "today" : null;
    case "sacuvani":
      return only ? "saved" : null;
    case "termini":
      return only || (query.size === 2 && query.get("prikaz") === "historija")
        ? "appointments"
        : null;
    // An open conversation hides the bar itself (account.module.css, [data-message-chat]).
    case "poruke":
      return "messages";
    case "djelatnosti":
      return only ? "businesses" : null;
    default:
      return null;
  }
}

/** The administration and the content beside it: both have their own tabs and bar. */
export function administrationArea(pathname: string): boolean {
  return [navigation.administration, navigation.content].some(
    (root) => pathname === root || pathname.startsWith(`${root}/`),
  );
}

export type HeaderMenuGroup = { id: string; title?: string; items: NavigationDestination[] };

/**
 * The computer's profile menu (Airbnb: the round button with the initials and three lines), apart
 * from the account's own rows (AccountQuickMenu). There is no bar on a computer, so what the bar
 * and the account carry on a phone stands here; the logo and the search pill lead to Istraži.
 * `administration`: the separate "AhiBizz administracija" account (owner, 2026-12-03) has no
 * personal places; `mode`: in the owner's mode the places of AhiBizz stay with the person.
 */
export function headerMenuGroups(
  access: HeaderAccess,
  options: {
    installed: boolean;
    playEdition: boolean;
    supportAvailable: boolean;
    administration?: boolean;
    mode?: NavigationMode;
  },
): HeaderMenuGroup[] {
  const signedIn = access === "member" || access === "owner";
  const administration = access === "owner" && options.administration === true;
  const groups: HeaderMenuGroup[] = [];
  if (access === "guest")
    groups.push({
      id: "access",
      items: [
        { href: "/prijava", label: msg("Prijava"), icon: "user" },
        { href: "/registracija", label: msg("Napravi nalog"), icon: "plus" },
      ],
    });
  if (!signedIn || administration || options.mode !== "host")
    groups.push({
      id: "explore",
      title: "AhiBizz",
      items: [
        { href: navigation.map, label: msg("Mapa svijeta"), icon: "pin" },
        { href: navigation.people, label: msg("Ljudi"), icon: "people" },
        { href: navigation.reels, label: msg("Reels"), icon: "play" },
        { href: navigation.blog, label: msg("Blog"), icon: "doc" },
      ],
    });
  if (access === "owner")
    groups.push({
      id: "administration",
      title: msg("Administracija"),
      items: administration
        ? [
            { href: navigation.administration, label: msg("Administracija"), icon: "shield" },
            { href: navigation.content, label: msg("Sadržaj"), icon: "doc" },
          ]
        : [
            {
              href: navigation.administration,
              label: msg("Upravljanje platformom"),
              icon: "shield",
            },
          ],
    });
  const help: NavigationDestination[] = [
    { href: "/pomoc", label: msg("Pomoć i česta pitanja"), icon: "help" },
    { href: "/o-nama", label: msg("O nama"), icon: "info" },
    { href: "/privatnost", label: msg("Pravila privatnosti"), icon: "lock" },
  ];
  if (!options.playEdition && options.supportAvailable)
    help.push({ href: "/podrzi", label: msg("Doniraj"), icon: "heart" });
  if (!options.installed && !options.playEdition)
    help.push({ href: "/instaliraj", label: msg("Instaliraj aplikaciju"), icon: "download" });
  groups.push({ id: "help", title: msg("Pomoć i pravila"), items: help });
  return groups;
}

/** The menu's current item for this address: an account section, a profile or a list. */
export function headerCurrentDestination(pathname: string, query: URLSearchParams): string {
  // The directory home is drawn at "/" too (see lib/front-page.ts).
  if (pathname === "/") return homePath;
  if (
    pathname === "/nalog" &&
    query.getAll("odjeljak").length === 1 &&
    query.get("odjeljak") === "poruke"
  )
    return accountSectionPath("messages");
  if (pathname === "/nalog") {
    const section = query.getAll("odjeljak");
    if (section.length === 1) {
      const selected = section[0];
      const view = query.get("prikaz");
      if (selected === "termini" && view === "historija")
        return "/nalog?odjeljak=termini&prikaz=historija";
      if (selected === "djelatnosti" && query.get("novo") === "1")
        return "/nalog?odjeljak=djelatnosti&novo=1";
      if (
        selected &&
        ["termini", "djelatnosti", "sacuvani", "profil", "postavke", "pregled"].includes(selected)
      )
        return `/nalog?odjeljak=${selected}`;
    }
  }
  if (pathname === "/blog" && query.get("sacuvano") === "1") return "/blog?sacuvano=1";
  if (pathname.startsWith("/blog/")) return "/blog";
  if (pathname.startsWith("/reels/")) return "/reels";
  if (pathname.startsWith("/djelatnosti/")) return "/pretraga";
  if (pathname.startsWith("/ljudi/")) return "/ljudi";
  if (pathname.startsWith("/administracija/")) return "/administracija";
  return pathname;
}
