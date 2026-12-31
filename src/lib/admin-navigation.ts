import type { AdminListId, AdminQueueId } from "./admin-today";
import { mailboxPath } from "./mailbox";

/**
 * The sections of /administracija. The older query values keep their meaning ("pregled" is still
 * the business review queue; "odluke" and "upozorenja" became Danas on 2026-12-23), so links in
 * mails and pages already sent keep working.
 */
const adminSections = {
  danas: "today",
  odluke: "today",
  upozorenja: "today",
  odobrenja: "approvalQueue",
  nalozi: "accounts",
  pregled: "businessQueue",
  djelatnosti: "businesses",
  pravila: "rules",
  dnevnik: "log",
  clanarine: "memberships",
  uplate: "payments",
  pomoc: "aid",
  statistika: "statistics",
  sadrzaj: "content",
  recenzije: "reviews",
  sistem: "system",
  vise: "more",
} as const;

export type AdminSection = (typeof adminSections)[keyof typeof adminSections];

const sectionQueries: Record<AdminSection, keyof typeof adminSections> = {
  today: "danas",
  approvalQueue: "odobrenja",
  accounts: "nalozi",
  businessQueue: "pregled",
  businesses: "djelatnosti",
  rules: "pravila",
  log: "dnevnik",
  memberships: "clanarine",
  payments: "uplate",
  aid: "pomoc",
  statistics: "statistika",
  content: "sadrzaj",
  reviews: "recenzije",
  system: "sistem",
  more: "vise",
};

/** The items of the menu (drawings of 2026-12-23; docs/DEFINICIJA.md §8), and "Više" on a phone. */
export type AdminMenuItem =
  | "today"
  | "members"
  | "businesses"
  | "rules"
  | "mail"
  | "numbers"
  | "content"
  | "system"
  | "more";
const sectionItems: Record<AdminSection, AdminMenuItem> = {
  today: "today",
  approvalQueue: "members",
  accounts: "members",
  businessQueue: "businesses",
  businesses: "businesses",
  rules: "rules",
  log: "rules",
  memberships: "numbers",
  payments: "numbers",
  aid: "numbers",
  statistics: "numbers",
  content: "content",
  reviews: "content",
  system: "system",
  more: "more",
};
export function adminMenuItem(section: AdminSection): AdminMenuItem {
  return sectionItems[section];
}

/** Unknown or duplicated server query values select the default administrative pane. */
export function adminSection(value: unknown): AdminSection {
  return typeof value === "string" && Object.hasOwn(adminSections, value)
    ? adminSections[value as keyof typeof adminSections]
    : "today";
}

/** What waits under "Prijave i pravila": reports, questions and findings, one case beside them. */
export const reportsPath = "/administracija/zahtjevi";
/** One of them, open beside the list. */
export const reportPath = (id: string) => `${reportsPath}?zahtjev=${encodeURIComponent(id)}`;
/** Reels that members sent: what waits for a look and what is published. */
export const adminReelsPath = "/administracija/reels";

/** Pane changes discard unrelated query values and stale anchors, as account navigation does. */
export function adminSectionPath(section: AdminSection): string {
  // Its own page (the older section address leads there): the decisions are server actions.
  if (section === "rules") return reportsPath;
  const query = Object.hasOwn(sectionQueries, section) ? sectionQueries[section] : "danas";
  return `/administracija?odjeljak=${query}`;
}

/** A list opened with one of its filters, for the rows of Danas. */
export const adminListPath = (section: "accounts" | "businesses", show: string) =>
  `${adminSectionPath(section)}&prikaz=${show}`;

/** One business in the review queue: its row in Danas leads straight to it. */
export function adminBusinessPath(businessId: string): string {
  return `${adminSectionPath("businessQueue")}&djelatnost=${encodeURIComponent(businessId)}`;
}

/** Back from the screens of one business that its owner and the administration share. */
export function businessScreenBack(role: string | undefined, businessId: string): string {
  return role === "owner" ? adminBusinessPath(businessId) : "/nalog?odjeljak=djelatnosti";
}

/** The form for a new one, over the list. */
export const newBusinessPath = `${adminSectionPath("businesses")}&nova=1`;

/** The business named in the address, when it is one well-formed id; otherwise none. */
export function readAdminBusiness(params: URLSearchParams): string | null {
  const values = params.getAll("djelatnost");
  const value = values.length === 1 ? values[0] : undefined;
  return value && businessId.test(value) ? value : null;
}
const businessId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function readAdminNavigation(params: URLSearchParams): AdminSection {
  const values = params.getAll("odjeljak");
  return adminSection(values.length === 1 ? values[0] : undefined);
}

/**
 * Content the visitor sees is edited in its own place, apart from work with people and businesses.
 * These pages are owner-only like administration; the address never grants access.
 */
export const contentPaths = {
  home: "/sadrzaj",
  articles: "/sadrzaj/clanci",
  design: "/sadrzaj/izgled",
  designFrame: "/sadrzaj/izgled/pregled",
  categories: "/sadrzaj/kategorije",
  questions: "/sadrzaj/pitanja",
  translations: "/sadrzaj/prijevodi",
  offers: "/sadrzaj/akcije",
} as const;

/** This closed return destination never grants access; the server still requires an owner. */
export const businessImportPath = "/administracija/uvoz-prijava";
export const businessLocationBatchPath = "/administracija/lokacije";
export const adminMailPath = "/administracija/emailovi";
/** One member's card: her notes, payments, businesses and account in one place. */
export const memberCardPath = (userId: string) =>
  `/administracija/clanovi/${encodeURIComponent(userId)}`;
/** What works and what does not: the jobs, the mail and the faults of the last 30 days (0132). */
export const systemStatusPath = "/administracija/stanje";
/** The list of investors' applications; one application stands under it by its id. */
export const investorApplicationsPath = "/administracija/investitori";
/**
 * Pre-registrations: the import that gives each person an account and a draft of her business,
 * and the e-mail to them. Apart from the older import of businesses beside it.
 */
export const preregistrationsPath = "/administracija/pretprijave";
/**
 * "Tačke na mapi": published businesses that state an exact address and have no point on the map
 * get one from that address (the owner's decision of 2026-12-05).
 */
export const mapPointsPath = "/administracija/tacke-na-mapi";
/** "Kategorije djelatnosti": the administration changes a published business's category. */
export const businessCategoryPath = "/administracija/kategorije-djelatnosti";
/** "AhiBizz je otvoren": the one e-mail to everyone who asked for an account, sent after opening. */
export const openingMailPath = "/administracija/otvaranje";
/** Warnings and inspection (docs/OPOMENE-I-RECENZIJE.md): the queue and the inspectors. */
export const moderationQueuePath = "/administracija/opomene";
export const inspectorsPath = "/administracija/inspektori";
/** Reviews the owners of businesses reported as false (Recenzije, screen 4). */
export const reviewReportsPath = "/administracija/prijavljene-recenzije";
/** The home's sponsored banner: set by the administration alone, never charged (migration 0074). */
export const homeBannerPath = "/administracija/baner";
/**
 * "Istaknute na početnoj": the administration alone chooses them (owner 2026-12-01), never a
 * paid promotion or a package (migration 0075).
 */
export const homeFeaturedPath = "/administracija/istaknute";
/** Banners bought with Ahi credits that wait for the administration's approval (0085). */
export const sponsoredBannersPath = "/administracija/sponzorisano";
const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const account = "[A-Za-z0-9_-]{1,128}";
/**
 * The card of one member and the moderation screens of one account, warning, inspector or new
 * warning, exactly as the screens build them (src/lib/moderation.ts); anything else is no
 * destination.
 */
const oneSubjectReturn = new RegExp(
  `^(?:/administracija/clanovi/${account}` +
    `|/administracija/opomene/nalog/${account}|/administracija/opomene/opomena/${uuid}` +
    `|/administracija/inspektori/${account}|${reportsPath}\\?zahtjev=${uuid}` +
    `|/administracija/opomene/nova\\?djelatnost=${uuid}(?:&(?:inspekcija|prijava)=${uuid})?)$`,
);
export function adminReturnPath(value: unknown): string | null {
  if (
    value === "/administracija" ||
    value === reportsPath ||
    value === contentPaths.home ||
    value === contentPaths.articles ||
    value === contentPaths.design ||
    value === contentPaths.categories ||
    value === contentPaths.questions ||
    value === contentPaths.translations ||
    value === contentPaths.offers ||
    value === adminReelsPath ||
    value === businessImportPath ||
    value === businessLocationBatchPath ||
    value === adminMailPath ||
    value === mailboxPath ||
    value === systemStatusPath ||
    value === investorApplicationsPath ||
    value === preregistrationsPath ||
    value === mapPointsPath ||
    value === businessCategoryPath ||
    value === openingMailPath ||
    value === moderationQueuePath ||
    value === inspectorsPath ||
    value === reviewReportsPath ||
    value === homeBannerPath ||
    value === homeFeaturedPath ||
    value === sponsoredBannersPath ||
    // The landing editor, the social posts and the separate administration account.
    value === "/administracija/naslovna" ||
    value === "/administracija/objave" ||
    value === "/administracija/odvojena"
  )
    return value;
  if (typeof value !== "string") return null;
  if (oneSubjectReturn.test(value)) return value;
  const match = new RegExp(
    `^/administracija\\?odjeljak=([a-z]+)(?:&djelatnost=${uuid}|&prikaz=[a-z-]{1,30}|&clan=${account})?$`,
  ).exec(value);
  if (!match?.[1] || !Object.hasOwn(adminSections, match[1])) return null;
  // A business is named only in its review queue, a member only over the payments of one.
  if (value.includes("&djelatnost=") && match[1] !== "pregled") return null;
  if (value.includes("&clan=") && match[1] !== "uplate") return null;
  if (
    value.includes("&prikaz=") &&
    !["nalozi", "djelatnosti", "dnevnik", "clanarine", "uplate"].includes(match[1])
  )
    return null;
  return value;
}

/**
 * The menu in its drawn order, each item with the parts its segment shows. A part is a page of its
 * own or a section of /administracija; `queues` names what waits there and `list` a whole list,
 * whose number stands beside the part (src/lib/admin-today.ts).
 */
export type AdminPart = {
  label: string;
  href: string;
  queues?: readonly AdminQueueId[];
  list?: AdminListId;
};
export const adminMenu: readonly {
  id: Exclude<AdminMenuItem, "more">;
  label: string;
  /** The name under an icon of the phone's dock, where the whole one is too long. */
  short?: string;
  href: string;
  parts: readonly AdminPart[];
}[] = [
  { id: "today", label: "Danas", href: adminSectionPath("today"), parts: [] },
  {
    id: "members",
    label: "Članovi",
    href: adminSectionPath("accounts"),
    parts: [
      { label: "Svi članovi", href: adminSectionPath("accounts"), list: "members" },
      { label: "Pretprijave", href: preregistrationsPath, list: "preregistrations" },
      { label: "Investitori", href: investorApplicationsPath, list: "investors" },
    ],
  },
  {
    id: "businesses",
    label: "Djelatnosti",
    href: adminSectionPath("businesses"),
    parts: [
      { label: "Spisak", href: adminSectionPath("businesses") },
      { label: "Kategorije", href: businessCategoryPath },
      { label: "Mapa i lokacije", href: mapPointsPath },
      { label: "Istaknuto na početnoj", href: homeFeaturedPath },
      { label: "Uvoz", href: businessImportPath },
    ],
  },
  {
    id: "rules",
    label: "Prijave i pravila",
    short: "Prijave",
    href: adminSectionPath("rules"),
    parts: [
      {
        label: "Čeka",
        href: adminSectionPath("rules"),
        queues: ["reports", "reviews", "moderation"],
      },
      { label: "Opomene", href: moderationQueuePath },
      { label: "Recenzije", href: reviewReportsPath },
      { label: "Inspektori", href: inspectorsPath },
      { label: "Dnevnik odluka", href: adminSectionPath("log") },
    ],
  },
  { id: "mail", label: "Pošta", href: mailboxPath, parts: [] },
  {
    id: "numbers",
    label: "Članarine i brojke",
    href: adminSectionPath("memberships"),
    parts: [
      { label: "Članarine", href: adminSectionPath("memberships") },
      { label: "Krediti i uplate", href: adminSectionPath("payments") },
      { label: "Pomoć udruženja", href: adminSectionPath("aid") },
      { label: "Plaćena mjesta", href: sponsoredBannersPath, queues: ["banners"] },
      { label: "Statistika", href: adminSectionPath("statistics") },
    ],
  },
  { id: "content", label: "Sadržaj", href: adminSectionPath("content"), parts: [] },
  { id: "system", label: "Sistem", href: adminSectionPath("system"), parts: [] },
];

/** The way back of a page that is no part of its item's segment. */
export type AdminBack = { href: string; label: string };
export const contentBack: AdminBack = { href: adminSectionPath("content"), label: "Sadržaj" };
export const systemBack: AdminBack = { href: adminSectionPath("system"), label: "Sistem" };
export const membersBack: AdminBack = { href: adminSectionPath("accounts"), label: "Članovi" };
export const businessesBack: AdminBack = {
  href: adminSectionPath("businesses"),
  label: "Djelatnosti",
};
export const mapBack: AdminBack = { href: mapPointsPath, label: "Mapa i lokacije" };
export const categoryBack: AdminBack = { href: businessCategoryPath, label: "Kategorije" };

/** Which part of its item each page belongs to: the most exact address first. */
const pageParts: [RegExp, AdminMenuItem, string?][] = [
  [/^\/administracija\/clanovi(?:\/|$)/, "members", adminSectionPath("accounts")],
  [/^\/administracija\/pretprijave(?:\/|$)/, "members", preregistrationsPath],
  [/^\/administracija\/investitori(?:\/|$)/, "members", investorApplicationsPath],
  [
    /^\/(?:administracija\/kategorije-djelatnosti|sadrzaj\/kategorije)(?:\/|$)/,
    "businesses",
    businessCategoryPath,
  ],
  [/^\/administracija\/(?:tacke-na-mapi|lokacije)(?:\/|$)/, "businesses", mapPointsPath],
  [/^\/administracija\/istaknute(?:\/|$)/, "businesses", homeFeaturedPath],
  [/^\/administracija\/uvoz-prijava(?:\/|$)/, "businesses", businessImportPath],
  [/^\/administracija\/zahtjevi(?:\/|$)/, "rules", adminSectionPath("rules")],
  [/^\/administracija\/opomene(?:\/|$)/, "rules", moderationQueuePath],
  [/^\/administracija\/prijavljene-recenzije(?:\/|$)/, "rules", reviewReportsPath],
  [/^\/administracija\/inspektori(?:\/|$)/, "rules", inspectorsPath],
  [/^\/administracija\/posta(?:\/|$)/, "mail"],
  [/^\/administracija\/sponzorisano(?:\/|$)/, "numbers", sponsoredBannersPath],
  [/^\/administracija\/(?:baner|objave|reels|naslovna)(?:\/|$)/, "content"],
  [/^\/sadrzaj(?:\/|$)/, "content"],
  [/^\/administracija\/(?:emailovi|otvaranje|odvojena|stanje)(?:\/|$)/, "system"],
  [/^\/administracija\//, "today"],
];

/**
 * Where a page of the administration stands: the item that lights up in the menu and the part of
 * its segment. Null for anything else, and for the preview the home's editor draws in its frame.
 */
export function adminPlace(
  path: string,
  params: URLSearchParams,
): { item: AdminMenuItem; part: string | null } | null {
  if (path === contentPaths.designFrame) return null;
  if (path === "/administracija") {
    const section = readAdminNavigation(params);
    // The two queues are filters of the first part of their item.
    const part =
      section === "approvalQueue"
        ? "accounts"
        : section === "businessQueue"
          ? "businesses"
          : section;
    return { item: adminMenuItem(section), part: adminSectionPath(part) };
  }
  for (const [pattern, item, part] of pageParts)
    if (pattern.test(path)) return { item, part: part ?? null };
  return null;
}
