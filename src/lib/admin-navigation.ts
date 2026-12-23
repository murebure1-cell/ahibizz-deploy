/**
 * The web administration's sections. The older query values keep their meaning ("pregled" is
 * still the business review queue), so links in mails and pages already sent keep working.
 */
const adminSections = {
  danas: "today",
  odluke: "decisions",
  odobrenja: "approvalQueue",
  pregled: "businessQueue",
  nalozi: "accounts",
  djelatnosti: "businesses",
  sadrzaj: "content",
  recenzije: "reviews",
  clanarine: "memberships",
  statistika: "statistics",
  upozorenja: "alerts",
  sistem: "system",
  pravila: "rules",
} as const;

export type AdminSection = (typeof adminSections)[keyof typeof adminSections];

const sectionQueries: Record<AdminSection, keyof typeof adminSections> = {
  today: "danas",
  decisions: "odluke",
  approvalQueue: "odobrenja",
  businessQueue: "pregled",
  accounts: "nalozi",
  businesses: "djelatnosti",
  content: "sadrzaj",
  reviews: "recenzije",
  memberships: "clanarine",
  statistics: "statistika",
  alerts: "upozorenja",
  system: "sistem",
  rules: "pravila",
};

/**
 * The menu items (drawing "Meni prijedlog", 2026-12-15; docs/DEFINICIJA.md §8): Danas, Članovi
 * with Članarine i brojke, Djelatnosti, Prijave i pravila, Sadržaj, Alati. Odluke and Upozorenja
 * are tabs of Danas, Statistika a tab of Članarine i brojke. Queues and sub-views light up their
 * item.
 */
export type AdminMenuItem =
  | "today"
  | "members"
  | "businesses"
  | "rules"
  | "content"
  | "numbers"
  | "system";
export function adminMenuItem(section: AdminSection): AdminMenuItem {
  if (section === "decisions" || section === "alerts") return "today";
  if (section === "accounts" || section === "approvalQueue") return "members";
  if (section === "businesses" || section === "businessQueue") return "businesses";
  if (section === "reviews") return "content";
  if (section === "memberships" || section === "statistics") return "numbers";
  return section;
}

/** Unknown or duplicated server query values select the default administrative pane. */
export function adminSection(value: unknown): AdminSection {
  return typeof value === "string" && Object.hasOwn(adminSections, value)
    ? adminSections[value as keyof typeof adminSections]
    : "today";
}

/** Pane changes discard unrelated query values and stale anchors, as account navigation does. */
export function adminSectionPath(section: AdminSection): string {
  const query = Object.hasOwn(sectionQueries, section) ? sectionQueries[section] : "danas";
  return `/administracija?odjeljak=${query}`;
}

/** One business in the review queue: "Otvori" on its card in Odluke leads straight to it. */
export function adminBusinessPath(businessId: string): string {
  return `${adminSectionPath("businessQueue")}&djelatnost=${encodeURIComponent(businessId)}`;
}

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
} as const;

/** This closed return destination never grants access; the server still requires an owner. */
export const businessImportPath = "/administracija/uvoz-prijava";
export const businessLocationBatchPath = "/administracija/lokacije";
export const adminMailPath = "/administracija/emailovi";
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
 * The moderation screens of one account, warning, inspector or new warning, exactly as the
 * screens build them (src/lib/moderation.ts); anything else is no destination.
 */
const moderationReturn = new RegExp(
  `^(?:/administracija/opomene/nalog/${account}|/administracija/opomene/opomena/${uuid}` +
    `|/administracija/inspektori/${account}` +
    `|/administracija/opomene/nova\\?djelatnost=${uuid}(?:&(?:inspekcija|prijava)=${uuid})?)$`,
);
export function adminReturnPath(value: unknown): string | null {
  if (
    value === "/administracija" ||
    value === "/administracija/zahtjevi" ||
    value === contentPaths.home ||
    value === contentPaths.articles ||
    value === contentPaths.design ||
    value === contentPaths.categories ||
    value === "/administracija/reels" ||
    value === businessImportPath ||
    value === businessLocationBatchPath ||
    value === adminMailPath ||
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
  if (moderationReturn.test(value)) return value;
  const match = new RegExp(`^/administracija\\?odjeljak=([a-z]+)(?:&djelatnost=${uuid})?$`).exec(
    value,
  );
  if (!match?.[1] || !Object.hasOwn(adminSections, match[1])) return null;
  // A business is named only in its review queue.
  if (value.includes("&djelatnost=") && match[1] !== "pregled") return null;
  return value;
}

/** The way back of a tool under Djelatnosti (labels are `t()` sources). */
export type AdminToolBack = { href: string; label: "Djelatnosti" | "Alati" };
export const businessesBack: AdminToolBack = {
  href: adminSectionPath("businesses"),
  label: "Djelatnosti",
};
/** Pretprijave stand under Alati, as drawn on "Računar" (2026-12-16). */
export const systemBack = { href: adminSectionPath("system"), label: "Alati" } as const;

/**
 * The tool pages around the administration (its own address and the content editing) stand in
 * the administration's sidebar on a computer; this says which item lights up for a path, or null
 * where the page draws the sidebar itself (the administration's home) or needs the whole width
 * (the landing and home editors and the editor's preview frame).
 */
const toolMenu: [RegExp, AdminMenuItem][] = [
  [/^\/administracija\/(?:inspektori|opomene|prijavljene-recenzije|zahtjevi)(?:\/|$)/, "rules"],
  [
    /^\/administracija\/(?:istaknute|kategorije-djelatnosti|lokacije|tacke-na-mapi|uvoz-prijava)(?:\/|$)/,
    "businesses",
  ],
  [
    /^\/administracija\/(?:investitori|odvojena|otvaranje|emailovi|pretprijave|stanje)(?:\/|$)/,
    "system",
  ],
  [/^\/administracija\/sponzorisano(?:\/|$)/, "numbers"],
  [/^\/administracija\/(?:baner|objave|reels)(?:\/|$)/, "content"],
  [/^\/sadrzaj(?:\/(?:clanci|kategorije))?(?:\/|$)/, "content"],
];
export function adminToolMenuItem(path: string): AdminMenuItem | null {
  if (/^\/(?:administracija\/naslovna|sadrzaj\/izgled)(?:\/|$)/.test(path)) return null;
  for (const [pattern, item] of toolMenu) if (pattern.test(path)) return item;
  return path.startsWith("/administracija/") ? "today" : null;
}
