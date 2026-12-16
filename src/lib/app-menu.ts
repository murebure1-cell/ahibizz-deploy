import type { IconName } from "../components/Icon";
import { msg } from "./i18n/translate";
import { investmentPaths } from "./investment";

/**
 * The places outside the account (approved drawing "Meni prijedlog", 2026-12-15): AhiBizz and
 * Pomoć i pravila. A member reaches them on "Moj profil"; the menu screen holds them only for a
 * guest and for the administration account, so each place is listed once.
 */
export type AppMenuAccess = "guest" | "administration";
export type AppMenuRow = {
  label: string;
  icon: IconName;
  /** Missing for a function that is announced but not built yet: the row says "Uskoro". */
  href?: string;
};
export type AppMenuGroup = { id: string; title: string; rows: AppMenuRow[] };
export type AppMenuOptions = {
  installed: boolean;
  playEdition: boolean;
  supportAvailable: boolean;
};

export const menuPath = "/meni";
export const languagePath = "/jezik";
/** `?od=` on the language screen when Postavke opened it, so its way back leads there. */
export const languageFromSettings = "postavke";

/** AhiBizz and Pomoć i pravila, in the drawn order; shared by the menu and "Moj profil". */
export function placeGroups(options: AppMenuOptions): AppMenuGroup[] {
  const help: AppMenuRow[] = [
    { label: msg("Pomoć i kontakt"), icon: "help", href: "/pomoc" },
    { label: msg("O AhiBizzu"), icon: "info", href: "/o-nama" },
    { label: msg("Pravila zajednice"), icon: "book", href: "/pravila-zajednice" },
    { label: msg("Privatnost"), icon: "lock", href: "/privatnost" },
  ];
  if (!options.installed && !options.playEdition)
    help.push({ label: msg("Instaliraj aplikaciju"), icon: "download", href: "/instaliraj" });
  if (!options.playEdition && options.supportAvailable)
    help.push({ label: msg("Doniraj"), icon: "heart", href: "/podrzi" });
  return [
    {
      id: "ahibizz",
      title: "AhiBizz",
      rows: [
        { label: msg("Mapa svijeta"), icon: "pin", href: "/mapa" },
        { label: msg("Akcije"), icon: "qr", href: "/akcije" },
        { label: msg("Reels"), icon: "play", href: "/reels" },
        { label: msg("Blog"), icon: "doc", href: "/blog" },
        // The page beside the landing page and the screen before the investors' web page: the
        // Play edition has neither, so there the rows say "Uskoro" and lead nowhere.
        options.playEdition
          ? { label: msg("AHI zajednica"), icon: "board" }
          : { label: msg("AHI zajednica"), icon: "board", href: "/zajednica" },
        options.playEdition
          ? { label: msg("AHI Investment"), icon: "chart" }
          : { label: msg("AHI Investment"), icon: "chart", href: investmentPaths.screen },
      ],
    },
    { id: "help", title: msg("Pomoć i pravila"), rows: help },
  ];
}

/**
 * The menu screen's lists. A guest ends with the language (the theme is drawn beside it on the
 * screen); the administration account has its language and look in Postavke, in its dock.
 * Presentation only; every page and interface checks the session itself.
 */
export function appMenuGroups(access: AppMenuAccess, options: AppMenuOptions): AppMenuGroup[] {
  const groups = placeGroups(options);
  if (access === "guest")
    groups.push({
      id: "appearance",
      title: msg("Jezik i izgled"),
      rows: [{ label: msg("Jezik"), icon: "globe", href: languagePath }],
    });
  return groups;
}
