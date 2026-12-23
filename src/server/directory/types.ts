import type { BusinessBadgeHeld } from "../../lib/badges";
import type { BusinessDetails } from "../../lib/business-details";
import type { BusinessMediaSummary } from "../../lib/business-media";
import type { ReviewSummary } from "../../lib/reviews";
import type { SponsoredReach } from "../../lib/sponsored";
export type BusinessStatus = "draft" | "pending" | "published" | "archived";
export type DirectoryCategory = {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  vehicleRental?: boolean;
  accommodation?: boolean;
  /** Works by appointment (0121): the app shows the booking step when a business is made. */
  booking?: boolean;
};
export type BusinessFields = {
  title: string;
  categoryId: string;
  subcategoryId: string | null;
  /** Up to five more subcategories of the same category, in the order chosen (0089, 0121). */
  extraSubcategoryIds?: string[];
  description: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  websiteUrl: string | null;
  addressLine: string | null;
  city: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
};
export type DirectoryBusiness = BusinessFields & {
  editorialRevision?: { fields?: Partial<BusinessFields>; details?: BusinessDetails } | null;
  pendingMedia?: boolean;
  revisionDecision?: "approve-changes" | "reject-changes" | null;
  revisionRejection?: string | null;
  hasRentalVehicles?: boolean;
  hasStayUnits?: boolean;
  details?: BusinessDetails | null;
  reviews?: ReviewSummary;
  /** Achievement badges held (9b): the highest level of each, strongest first. Not a verification. */
  badges?: BusinessBadgeHeld[];
  media?: BusinessMediaSummary;
  /** Every subcategory in the order chosen: `subcategoryId` first, then the others (0121). */
  subcategoryIds?: string[];
  /** Opens in the last 30 days, and since Monday in Sarajevo; only in the owner's own list. */
  views?: number;
  weekViews?: number;
  moderationReturn?: { reason: string; createdAt: string; version: number } | null;
  id: string;
  ownerId: string;
  status: BusinessStatus;
  version: number;
  verified: boolean;
  featured: boolean;
  localFeatured?: boolean;
  /** A paid place ("Sponzorisano", migration 0085) orders it first in this list. */
  sponsored?: boolean;
  /** Every paid place held now (0131), whatever this list shows; only while there is one. */
  placed?: { home?: true; nearby?: true; category?: SponsoredReach } | null;
  /** The owner's paid package, shown as a mark on the card; null for Basic. */
  ownerPackage?: "startup" | "business" | null;
  /** "Vlasnica je sestra": the owner's own statement. Never a verification and never part of a package. */
  sisterLed?: boolean;
  /** "Usluga samo za žene": also the owner's own statement, never a verification or package. */
  womenOnlyService?: boolean;
  /**
   * The third warning suspended the business (migration 0071): it stays a draft, hidden from
   * every public read. Owner and administration only; never in a public answer.
   */
  suspended?: true;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  archivedAt: string | null;
};
export type PublicDirectoryBusiness = PublicBusinessFields & {
  /**
   * Takes appointments now: booking is on, with hours and an active service (the same rule as
   * the public booking). Read only by the home rows; nothing else sets it.
   */
  bookable?: boolean;
};
type PublicBusinessFields = Omit<
  DirectoryBusiness,
  | "editorialRevision"
  | "pendingMedia"
  | "revisionDecision"
  | "revisionRejection"
  | "ownerId"
  | "status"
  | "version"
  | "archivedAt"
  | "updatedAt"
  | "moderationReturn"
  | "hasRentalVehicles"
  | "hasStayUnits"
  | "suspended"
>;
export class DirectoryAccessError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** The request field at fault, where the contract names one. */
    readonly field?: string,
  ) {
    super("Directory action could not be completed.");
  }
}
export function fail(status: number, code: string, field?: string): never {
  throw new DirectoryAccessError(status, code, field);
}
