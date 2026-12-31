import { blockedPeoplePath } from "./account-blocks";
import { type AccountSection, accountSectionPath, readAccountNavigation } from "./account-return";
import { accountShortcuts } from "./account-shortcuts";
import { ownQuestionsPath } from "./activity";
import { msg } from "./i18n/translate";
import { memberCardPath } from "./member-card";
import { membershipPath } from "./packages";
import { marketingPath } from "./social-posts";
import { creditsPath, sponsoredPath } from "./sponsored";

/** The member's side menu on a computer: each section of /nalog is an item, and three pages. */
export type AccountMenuItem = AccountSection | "promotion" | "statistics" | "membership";

export const accountMenu: readonly {
  title?: string;
  items: readonly { id: AccountMenuItem; label: string; href: string }[];
}[] = [
  {
    items: [
      { id: "overview", label: msg("Pregled"), href: "/nalog" },
      { id: "messages", label: msg("Poruke"), href: accountSectionPath("messages") },
      {
        id: "appointments",
        label: msg("Termini i rezervacije"),
        href: accountSectionPath("appointments"),
      },
    ],
  },
  {
    title: msg("Posao"),
    items: [
      {
        id: "businesses",
        label: msg("Moje djelatnosti"),
        href: accountSectionPath("businesses"),
      },
      { id: "promotion", label: msg("Istakni se"), href: sponsoredPath },
      { id: "statistics", label: msg("Statistika"), href: "/nalog/analitika" },
      { id: "membership", label: msg("Članarina i krediti"), href: membershipPath },
    ],
  },
  {
    title: msg("Lično"),
    items: [
      { id: "profile", label: msg("Moj profil"), href: accountSectionPath("profile") },
      { id: "saved", label: msg("Sačuvano"), href: accountSectionPath("saved") },
      { id: "connections", label: msg("Prijatelji"), href: accountSectionPath("connections") },
      { id: "settings", label: msg("Postavke"), href: accountSectionPath("settings") },
    ],
  },
];

/** Every other page of the member's own area, under the item it belongs to. */
const pages: Record<string, AccountMenuItem> = {
  [accountShortcuts.notifications]: "overview",
  [ownQuestionsPath]: "messages",
  "/nalog/moji-zahtjevi": "appointments",
  "/nalog/akcije": "businesses",
  "/nalog/akcije/kasa": "businesses",
  "/nalog/akcije/pult": "businesses",
  "/nalog/jelovnik": "businesses",
  "/nalog/ponuda": "businesses",
  "/nalog/zahtjevi-ponude": "businesses",
  [accountShortcuts.manageReels]: "businesses",
  [sponsoredPath]: "promotion",
  [marketingPath]: "promotion",
  "/nalog/analitika": "statistics",
  [membershipPath]: "membership",
  [`${membershipPath}/basic`]: "membership",
  [`${membershipPath}/placanje`]: "membership",
  [`${membershipPath}/povratak`]: "membership",
  [creditsPath]: "membership",
  [`${creditsPath}/povratak`]: "membership",
  [`${membershipPath}/pomoc`]: "membership",
  [memberCardPath]: "profile",
  "/nalog/bedzevi": "profile",
  [accountShortcuts.savedSearches]: "saved",
  "/nalog/obavijesti/postavke": "settings",
  "/nalog/lozinka": "settings",
  "/nalog/prijave": "settings",
  "/nalog/google": "settings",
  "/nalog/podaci": "settings",
  "/nalog/verifikacija": "settings",
  "/nalog/vidljivost": "settings",
  "/nalog/ko-moze-pisati": "settings",
  [blockedPeoplePath]: "settings",
};

/** The item an address lights up; null for a page that stands outside the account's frame. */
export function accountPlace(path: string, params: URLSearchParams): AccountMenuItem | null {
  if (path === "/nalog") return readAccountNavigation(params).section;
  return Object.hasOwn(pages, path) ? (pages[path] as AccountMenuItem) : null;
}
