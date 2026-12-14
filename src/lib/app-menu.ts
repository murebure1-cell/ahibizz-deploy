import type { IconName } from "../components/Icon";
import { accountNotificationsPath, accountSectionPath } from "./account-return";
import { accountShortcuts } from "./account-shortcuts";
import { msg } from "./i18n/translate";
import { investmentPaths } from "./investment";
import { invitePath } from "./invite";
import { memberCardPath } from "./member-card";
import { moderationPaths } from "./moderation";
import { marketingPath } from "./social-posts";
import { creditsPath, sponsoredPath } from "./sponsored";

/**
 * The menu screen: everything that is not one of the five places in the bar. It is one list for
 * a guest, a member and the owner, so a place is added here once and is reachable by all who may
 * open it. The business owner's mode (docs/DEFINICIJA.md, part 8) opens it as its Meni tab.
 */
export type AppMenuAccess = "guest" | "member" | "owner";
export type AppMenuRow = {
  label: string;
  icon: IconName;
  /** Missing for a function that is announced but not built yet: the row says "Uskoro". */
  href?: string;
};
export type AppMenuGroup = { id: string; title: string; rows: AppMenuRow[] };

export const menuPath = "/meni";
/** The business owner's Meni (the fifth tab of the owner's bar): the same screen in that mode. */
export const hostMenuQuery = "nacin=vlasnik";
export const languagePath = "/jezik";
/** The language and the look in the account's settings, where the owner's menu and Profil lead. */
export const languageSettingsPath = "/nalog?odjeljak=postavke&prikaz=jezik";

/**
 * `administration`: the separate "AhiBizz administracija" account (auth_user.account_kind). It
 * sees only the administration (owner, 2026-12-03): none of a person's own rows, no deleting.
 * Presentation only; every page and interface checks the session itself.
 */
export function appMenuGroups(
  access: AppMenuAccess,
  options: {
    installed: boolean;
    playEdition: boolean;
    supportAvailable: boolean;
    administration?: boolean;
    inspector?: boolean;
    /**
     * The business owner's mode, the fifth version's Meni (components/menu/HostMenu.tsx): the
     * owner's own places first, the account in the owner's words, and neither the places of
     * AhiBizz nor deleting (deleting starts on the business's own screen and in the settings).
     */
    host?: boolean;
    /** Sponsored placement is switched on: its row and the credits lead somewhere. */
    sponsored?: boolean;
    /** The account holds a membership, so it has a member card to open. */
    memberCard?: boolean;
  },
): AppMenuGroup[] {
  const signedIn = access !== "guest";
  const administration = signedIn && options.administration === true;
  const host = signedIn && !administration && options.host === true;
  const language: AppMenuRow = { label: msg("Jezik"), icon: "globe", href: languagePath };
  const inspection: AppMenuRow = {
    label: msg("Inspekcija"),
    icon: "shield",
    href: moderationPaths.inspection,
  };
  const groups: AppMenuGroup[] = [];
  if (host) {
    // Publishing a Reel left the bar with "Objavi" (fifth redesign); it lives in the owner's mode.
    groups.push(
      {
        id: "host",
        title: msg("Djelatnosti"),
        rows: [
          { label: msg("Moje djelatnosti"), icon: "shop", href: accountShortcuts.businesses },
          { label: msg("Dodaj djelatnost"), icon: "plus", href: accountShortcuts.newBusiness },
          { label: msg("Analitika"), icon: "chart", href: "/nalog/analitika" },
          { label: msg("Moji reels"), icon: "film", href: accountShortcuts.manageReels },
          options.sponsored
            ? { label: msg("Sponzorisano"), icon: "megaphone", href: sponsoredPath }
            : { label: msg("Sponzorisano"), icon: "megaphone" },
          ...(options.sponsored
            ? [{ label: msg("Ahi krediti"), icon: "coin" as const, href: creditsPath }]
            : []),
          { label: msg("Marketing"), icon: "tag", href: marketingPath },
          { label: msg("Pozovi djelatnost"), icon: "share", href: invitePath },
        ],
      },
      {
        id: "account",
        title: msg("Nalog"),
        rows: [
          { label: msg("Postavke naloga"), icon: "sliders", href: accountShortcuts.settings },
          ...(options.memberCard
            ? [{ label: msg("Moja članska kartica"), icon: "card" as const, href: memberCardPath }]
            : []),
          { label: msg("Jezik i izgled"), icon: "globe", href: languageSettingsPath },
          ...(options.inspector ? [inspection] : []),
        ],
      },
    );
  } else
    groups.push(
      signedIn
        ? {
            id: "account",
            title: msg("Nalog"),
            rows: administration
              ? [
                  { label: msg("Postavke"), icon: "sliders", href: accountSectionPath("settings") },
                  language,
                ]
              : [
                  { label: msg("Postavke"), icon: "sliders", href: accountSectionPath("settings") },
                  language,
                  // "Sačuvano" lives on the account page, and "Bedževi" waits until it is built
                  // (screen map, 2026-12-07): the menu holds only what works and is nowhere else.
                  { label: msg("Obavijesti"), icon: "bell", href: accountNotificationsPath },
                  ...(options.inspector ? [inspection] : []),
                ],
          }
        : { id: "app", title: msg("Aplikacija"), rows: [language] },
    );
  if (!host)
    groups.push({
      id: "ahibizz",
      title: "AhiBizz",
      rows: [
        { label: msg("Mapa svijeta"), icon: "pin", href: "/mapa" },
        { label: msg("Ljudi"), icon: "people", href: "/ljudi" },
        { label: msg("Reels"), icon: "play", href: "/reels" },
        { label: msg("Blog"), icon: "doc", href: "/blog" },
        // The page "AHI zajednica" beside the landing page; the Play edition does not have it, so
        // there the row keeps saying "Uskoro" and leads nowhere.
        options.playEdition
          ? { label: msg("AHI zajednica"), icon: "people" }
          : { label: msg("AHI zajednica"), icon: "people", href: "/zajednica" },
        // Its screen leads to the web page with the application, which the Play edition does not
        // have: there the row keeps saying "Uskoro" and leads nowhere.
        options.playEdition
          ? { label: msg("AHI Investment"), icon: "chart" }
          : { label: msg("AHI Investment"), icon: "chart", href: investmentPaths.screen },
      ],
    });
  if (access === "owner")
    groups.push({
      id: "admin",
      title: msg("Administracija"),
      rows: [
        { label: msg("Upravljanje platformom"), icon: "shield", href: "/administracija" },
        { label: msg("Odvojena administracija"), icon: "swap", href: "/administracija/odvojena" },
      ],
    });
  const help: AppMenuRow[] = [
    { label: msg("Pomoć i česta pitanja"), icon: "help", href: "/pomoc" },
    { label: msg("Kontakt"), icon: "mail", href: "/pomoc#kontakt" },
    { label: msg("O nama"), icon: "info", href: "/o-nama" },
    { label: msg("Pravilnik"), icon: "book", href: "/pravila-zajednice" },
    { label: msg("Pravila privatnosti"), icon: "lock", href: "/privatnost" },
  ];
  if (!options.playEdition && options.supportAvailable)
    help.push({ label: msg("Doniraj"), icon: "heart", href: "/podrzi" });
  if (!options.installed && !options.playEdition)
    help.push({ label: msg("Instaliraj aplikaciju"), icon: "download", href: "/instaliraj" });
  groups.push({ id: "help", title: msg("Pomoć i pravila"), rows: help });
  if (signedIn && !administration && !host)
    groups.push({
      id: "delete",
      title: msg("Brisanje"),
      rows: [
        {
          label: msg("Brisanje djelatnosti"),
          icon: "shop",
          href: accountSectionPath("businesses"),
        },
        { label: msg("Brisanje profila"), icon: "trash", href: "/brisanje-naloga" },
      ],
    });
  return groups;
}
