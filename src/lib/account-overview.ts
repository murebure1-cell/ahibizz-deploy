import { type AccountHome, isAccountHome } from "./account-home";
import { isNextAppointment, type NextAppointment } from "./next-appointment";
import { isPackageId, type PackageId, packageBusinessLimit } from "./packages";

export type OverviewBusiness = {
  id: string;
  title: string;
  status: "draft" | "pending" | "published";
  /**
   * How many parts a published business still lacks (`missingBusinessParts`); left out when
   * nothing is missing or the business is not published. The reminder on the overview.
   */
  gaps?: number;
};
/** The overview lists at most this many businesses; the rest are one tap away. */
export const overviewBusinessLimit = 5;

export type AccountOverviewFacts = {
  accountId: string;
  joinedAt: string;
  /** The number on the membership card (migration 0073); older responses may lack it. */
  memberNumber?: number;
  businesses: number;
  businessList: OverviewBusiness[];
  /** Null for the administrator account, which holds no package and has no business limit. */
  package: PackageId | null;
  businessLimit: number | null;
  unreadThreads: number;
  promotedBusinesses: number;
  /** Accepted friends, shown on the drawn profile. Older responses may lack it. */
  friends?: number;
  /** Opens of the public profile and of the account's businesses in the last 30 days. */
  profileViews?: number;
  businessViews?: number;
  nextAppointment?: NextAppointment | null;
  /**
   * The end of the package's free first months, when the account has such a term (migration
   * 0078: a pre-registered person's Basic, from her first access). A term, not a payment.
   */
  freeUntil?: string | null;
  /** Web billing is offered: the overview shows the way to "Moj paket". */
  billing?: true;
  /** Ahi credits are offered: "Sponzorisano" leads to its screen instead of "Uskoro". */
  sponsored?: true;
  /** With "Sponzorisano": the credit balance of this mode, or "unlimited" for the founder. */
  credits?: number | "unlimited";
  /** The free Basic year ended unpaid: the account cannot add until it pays. */
  membershipLapsed?: true;
  /**
   * Which profile the app draws (migration 0120's round; older responses lack these). The founder
   * keeps `package: "business"`; the administration's account holds no package. Enterprise is an
   * offer by agreement, never a membership: no account answers as one.
   */
  founder?: boolean;
  administration?: boolean;
  /** The member's own reviews that are not withdrawn. */
  reviewsWritten?: number;
  /** Appointment, rental and stay requests waiting for this owner, over all his businesses. */
  pendingRequests?: number;
  /** Count and sum of the visible reviews of his published businesses. */
  businessRating?: { count: number; sum: number };
  /** Only in the answer to `overviewHomePath`. */
  home?: AccountHome;
};
/** The overview with what "Pregled" on a computer adds; the plain address stays the cheap read. */
export const overviewHomePath = "/api/account/overview?pregled=1";

function rating(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const { count, sum } = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(count) &&
    Number.isSafeInteger(sum) &&
    (count as number) >= 0 &&
    (sum as number) >= (count as number) &&
    (sum as number) <= 5 * (count as number)
  );
}

function overviewBusiness(value: unknown): value is OverviewBusiness {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  const gaps = row.gaps;
  return (
    Object.keys(row).length === (gaps === undefined ? 3 : 4) &&
    (gaps === undefined || (Number.isSafeInteger(gaps) && (gaps as number) > 0)) &&
    typeof row.id === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(row.id) &&
    typeof row.title === "string" &&
    row.title.length > 0 &&
    row.title.length <= 120 &&
    (row.status === "draft" || row.status === "pending" || row.status === "published")
  );
}

export function readOverview(value: unknown, expectedId: string): AccountOverviewFacts {
  if (!value || typeof value !== "object" || !("overview" in value))
    throw new Error("Invalid account overview");
  const overview = value.overview as Partial<AccountOverviewFacts> | null;
  if (
    !overview ||
    overview.accountId !== expectedId ||
    (overview.nextAppointment != null && !isNextAppointment(overview.nextAppointment)) ||
    (overview.freeUntil != null &&
      (typeof overview.freeUntil !== "string" ||
        !Number.isFinite(Date.parse(overview.freeUntil)))) ||
    (overview.billing !== undefined && overview.billing !== true) ||
    (overview.sponsored !== undefined && overview.sponsored !== true) ||
    (overview.credits !== undefined &&
      overview.credits !== "unlimited" &&
      !Number.isSafeInteger(overview.credits)) ||
    (overview.membershipLapsed !== undefined && overview.membershipLapsed !== true) ||
    typeof overview.joinedAt !== "string" ||
    !Number.isFinite(Date.parse(overview.joinedAt)) ||
    !Array.isArray(overview.businessList) ||
    overview.businessList.length > overviewBusinessLimit ||
    !overview.businessList.every(overviewBusiness) ||
    overview.businessList.length > Number(overview.businesses) ||
    (overview.package === null
      ? overview.businessLimit !== null
      : !isPackageId(overview.package) ||
        // No limit with a package is the founder's Business.
        (overview.businessLimit === null
          ? overview.package !== "business"
          : overview.businessLimit !== packageBusinessLimit(overview.package))) ||
    (overview.founder !== undefined && typeof overview.founder !== "boolean") ||
    (overview.administration !== undefined && typeof overview.administration !== "boolean") ||
    (overview.businessRating !== undefined && !rating(overview.businessRating)) ||
    (overview.home !== undefined && !isAccountHome(overview.home)) ||
    [
      overview.memberNumber,
      overview.friends,
      overview.profileViews,
      overview.businessViews,
      overview.reviewsWritten,
      overview.pendingRequests,
    ].some(
      (value) => value !== undefined && (!Number.isSafeInteger(value) || (value as number) < 0),
    ) ||
    [overview.businesses, overview.unreadThreads, overview.promotedBusinesses].some(
      (value) => typeof value !== "number" || !Number.isSafeInteger(value) || value < 0,
    )
  )
    throw new Error("Invalid account overview");
  return overview as AccountOverviewFacts;
}
