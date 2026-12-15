import type { IconName } from "../components/Icon";
import { accountSectionPath } from "./account-return";
import { accountShortcuts } from "./account-shortcuts";
import { homePath } from "./front-page";
import type { HeaderAccess } from "./header-access";
import { msg } from "./i18n/translate";

export type NavigationDestination = { href: string; label: string; icon: IconName };

/**
 * `administration`: the separate "AhiBizz administracija" account sees only the administration
 * (owner, 2026-12-03), so it has no messages, appointments or publishing of its own.
 */
export function headerDestinations(
  access: HeaderAccess,
  options: {
    installed: boolean;
    playEdition: boolean;
    supportAvailable: boolean;
    administration?: boolean;
  },
) {
  const administration = access === "owner" && options.administration === true;
  const primary: NavigationDestination[] = [
    // The directory home's own address: "/" shows a guest the landing page instead.
    { href: homePath, label: msg("Početna"), icon: "home" },
    { href: "/pretraga", label: msg("Pretraga"), icon: "search" },
    { href: "/ljudi", label: msg("Ljudi"), icon: "people" },
  ];
  // The administration account's own places stand in the menu beside these (SiteHeader).
  if (access !== "guest" && !administration)
    primary.push({ href: "/nalog", label: msg("Moj profil"), icon: "user" });
  if ((access === "member" || access === "owner") && !administration)
    primary.push({ href: accountSectionPath("messages"), label: msg("Poruke"), icon: "message" });

  const business: NavigationDestination[] = [];
  const more: NavigationDestination[] = [
    { href: "/o-nama", label: msg("O AhiBizzu"), icon: "info" },
    { href: "/reels", label: msg("Reels"), icon: "play" },
    { href: "/blog", label: msg("AhiBizz blog"), icon: "info" },
    { href: "/pomoc", label: msg("Centar za pomoć"), icon: "message" },
  ];
  if (!options.playEdition && options.supportAvailable)
    more.push({ href: "/podrzi", label: msg("Doniraj"), icon: "heart" });
  if (!options.installed && !options.playEdition)
    more.push({ href: "/instaliraj", label: msg("Instaliraj aplikaciju"), icon: "download" });
  more.push({ href: "/privatnost", label: msg("Privatnost"), icon: "shield" });
  return { primary, business, more };
}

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
        ["termini", "djelatnosti", "sacuvani", "profil", "postavke"].includes(selected)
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

/**
 * One navigation model for the phone dock and the web top menu (drawing Početna, 2026-12-01):
 * the same addresses, only the set shown differs.
 */
export const navigation = {
  // "/" shows a guest the landing page, so both lead to the directory home's own address.
  home: homePath,
  search: "/pretraga",
  map: "/mapa",
  reels: "/reels",
  messages: accountSectionPath("messages"),
  appointments: accountShortcuts.appointments,
  publish: accountShortcuts.newBusiness,
  account: "/nalog",
  administration: "/administracija",
  content: "/sadrzaj",
  settings: accountSectionPath("settings"),
} as const;

/** Where the administration account works: the administration and the content beside it. */
export const administrationPlaces: readonly NavigationDestination[] = [
  { href: navigation.administration, label: msg("Administracija"), icon: "shield" },
  { href: navigation.content, label: msg("Sadržaj"), icon: "doc" },
];

/** The phone dock: notifications open from the bell in the header, so the dock carries search. */
/**
 * The phone dock as drawn (iPhone look, owner 2026-12-14): Početna, Ljudi, the app's own icon in
 * the middle for the businesses, Poruke and the profile. Publishing moved to "Objavi" on the
 * profile.
 */
export const dockDestinations: readonly NavigationDestination[] = [
  { href: navigation.home, label: msg("Početna"), icon: "home" },
  { href: "/ljudi", label: msg("Ljudi"), icon: "people" },
  { href: navigation.search, label: msg("Djelatnosti"), icon: "search" },
  { href: navigation.messages, label: msg("Poruke"), icon: "message" },
  { href: navigation.account, label: msg("Moj profil"), icon: "user" },
];

/**
 * The administration account's dock: no publishing, messages or profile of its own; its own
 * account is only its settings (password, sign-ins, language and look).
 */
export const administrationDockDestinations: readonly NavigationDestination[] = [
  { href: navigation.home, label: msg("Početna"), icon: "home" },
  { href: navigation.search, label: msg("Pretraga"), icon: "search" },
  ...administrationPlaces,
  { href: navigation.settings, label: msg("Postavke"), icon: "sliders" },
];

export function dockDestinationsFor(administration: boolean): readonly NavigationDestination[] {
  return administration ? administrationDockDestinations : dockDestinations;
}

/**
 * The web top menu (from 1000px): a guest's or an unread account's four, a member's six. The
 * administration account gets the administration and the content in place of its own messages
 * and appointments.
 */
export function webMenuDestinations(
  access: HeaderAccess,
  administration = false,
): NavigationDestination[] {
  const destinations: NavigationDestination[] = [
    { href: navigation.home, label: msg("Početna"), icon: "home" },
    { href: navigation.search, label: msg("Pretraga"), icon: "search" },
    { href: navigation.map, label: msg("Mapa"), icon: "pin" },
    { href: navigation.reels, label: msg("Reels"), icon: "play" },
  ];
  if (access === "owner" && administration) destinations.push(...administrationPlaces);
  else if (access === "member" || access === "owner")
    destinations.push(
      { href: navigation.messages, label: msg("Poruke"), icon: "message" },
      { href: navigation.appointments, label: msg("Moji termini"), icon: "calendar" },
    );
  return destinations;
}

/** The web top menu's current item for this address, or null when the page is none of them. */
export function webMenuCurrent(pathname: string, query: URLSearchParams): string | null {
  if (pathname === navigation.map || pathname.startsWith(`${navigation.map}/`))
    return navigation.map;
  const current = headerCurrentDestination(pathname, query);
  // The appointment history is a view of the same appointments.
  if (current === accountShortcuts.appointmentHistory) return navigation.appointments;
  if (pathname === navigation.content || pathname.startsWith(`${navigation.content}/`))
    return navigation.content;
  const destinations: string[] = [
    navigation.home,
    navigation.search,
    navigation.reels,
    navigation.messages,
    navigation.appointments,
    navigation.administration,
  ];
  return destinations.includes(current) ? current : null;
}
