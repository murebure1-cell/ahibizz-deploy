import type { IconName } from "../components/Icon";
import { accountNotificationsPath, accountSectionPath } from "./account-return";
import { msg } from "./i18n/translate";
import { investmentPaths } from "./investment";
import { moderationPaths } from "./moderation";

/**
 * The menu screen: everything that is not one of the five places in the dock. It is one list for
 * a guest, a member and the owner, so a place is added here once and is reachable by all who may
 * open it.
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
export const languagePath = "/jezik";
/** `?od=` on the language screen when Postavke opened it, so its way back leads there. */
export const languageFromSettings = "postavke";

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
  },
): AppMenuGroup[] {
  const signedIn = access !== "guest";
  const administration = signedIn && options.administration === true;
  const language: AppMenuRow = { label: msg("Jezik"), icon: "globe", href: languagePath };
  const inspection: AppMenuRow = {
    label: msg("Inspekcija"),
    icon: "shield",
    href: moderationPaths.inspection,
  };
  const groups: AppMenuGroup[] = [];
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
    { label: msg("Pravila zajednice"), icon: "book", href: "/pravila-zajednice" },
    { label: msg("Pravila privatnosti"), icon: "lock", href: "/privatnost" },
  ];
  if (!options.playEdition && options.supportAvailable)
    help.push({ label: msg("Doniraj"), icon: "heart", href: "/podrzi" });
  if (!options.installed && !options.playEdition)
    help.push({ label: msg("Instaliraj aplikaciju"), icon: "download", href: "/instaliraj" });
  groups.push({ id: "help", title: msg("Pomoć i pravila"), rows: help });
  if (signedIn && !administration)
    groups.push({
      id: "delete",
      title: msg("Brisanje"),
      rows: [
        {
          label: msg("Brisanje djelatnosti"),
          icon: "shop",
          href: accountSectionPath("businesses"),
        },
        { label: msg("Brisanje naloga"), icon: "trash", href: "/brisanje-naloga" },
      ],
    });
  return groups;
}
