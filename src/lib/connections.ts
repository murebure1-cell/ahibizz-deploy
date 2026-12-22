import { type Badge, badgeLook } from "./badges";
import { isPackageId, type PackageId } from "./packages";
import {
  isProfileCountryCode,
  type ProfileBadges,
  type ProfileImageKind,
  readProfileBadges,
  type WorkStatus,
  workStatusLabels,
} from "./people";

export type PublicPerson = ProfileBadges & {
  id: string;
  name: string;
  city: string | null;
  countryCode: string | null;
  bio: string | null;
  skills: string[];
  workStatus: WorkStatus;
  photoVersion: number | null;
  coverVersion: number | null;
} & PersonListFacts;
/**
 * What a row of the people lists adds (search, requests, friends); the single profile and a
 * server from before this round send none of it.
 */
export type PersonListFacts = {
  /** Accepted friends in common with the viewer; null for a guest or when she hides her count. */
  mutualFriends?: number | null;
  /** "YYYY-MM", on Sarajevo's clock. */
  joinedMonth?: string;
  /** She owns a published business marked "Vlasnica je sestra": the owner's statement, not a check. */
  sisterLed?: boolean;
  /** Her first published business. */
  business?: { id: string; title: string } | null;
};
/** The counts on a public profile, as drawn: published businesses, friends, year of joining. */
/** Friends is null when the person chose not to show how many friends they have. */
/**
 * `membership` is the package whose card the profile shows (Basic, Startup or Business), or null
 * for an account that carries no card (the administration). The member number is never public.
 */
export type PublicPersonStats = {
  businesses: number;
  friends: number | null;
  joinedYear: number;
  membership: PackageId | null;
  /** The badges the person has earned, in the order of the "Bedževi" screen. */
  badges: Badge["id"][];
  /** Her visible reviews and the published reels of her businesses; null when she hides them. */
  reviews?: number | null;
  reels?: number | null;
  /** "YYYY-MM", beside joinedYear. */
  joinedMonth?: string;
};
const month = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value);
export function readPublicPersonStats(value: unknown): PublicPersonStats | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const count = (item: unknown) => Number.isSafeInteger(item) && (item as number) >= 0;
  if (
    !count(row.businesses) ||
    !(row.friends === null || count(row.friends)) ||
    !Number.isSafeInteger(row.joinedYear) ||
    (row.joinedYear as number) < 2000 ||
    (row.joinedYear as number) > 3000 ||
    !(row.membership === null || isPackageId(row.membership))
  )
    return null;
  // An older reply has no badges; an unknown one is left out.
  const badges = (Array.isArray(row.badges) ? row.badges : []).filter(
    (id): id is Badge["id"] => typeof id === "string" && Object.hasOwn(badgeLook, id),
  );
  return {
    businesses: row.businesses as number,
    friends: row.friends as number | null,
    joinedYear: row.joinedYear as number,
    membership: row.membership as PackageId | null,
    badges,
    // An older reply has none of these; a malformed one is left out rather than refused.
    ...(row.reviews === null || count(row.reviews)
      ? { reviews: row.reviews as number | null }
      : {}),
    ...(row.reels === null || count(row.reels) ? { reels: row.reels as number | null } : {}),
    ...(month(row.joinedMonth) ? { joinedMonth: row.joinedMonth } : {}),
  };
}
export type ProfileVisibility = { isPublic: boolean; profileVersion: number };
export type ConnectionStatus = "pending" | "accepted" | "declined" | "cancelled" | "removed";
export type ConnectionRelationship = {
  id: string | null;
  status: ConnectionStatus | "none";
  direction: "incoming" | "outgoing" | null;
  version: number;
  personId: string;
};
export type Relationship = ConnectionRelationship;
export type ConnectionItem = ConnectionRelationship & { person: PublicPerson | null };
export type ConnectionPage = {
  items: ConnectionItem[];
  page: number;
  hasMore: boolean;
  /** Everything in this list, over all pages; an older server sends none. */
  total?: number;
};
export type PublicPeoplePage = {
  items: PublicPerson[];
  page: number;
  hasMore: boolean;
  total?: number;
};
export type ConnectionView = "incoming" | "outgoing" | "contacts";
export type ConnectionAction = "accept" | "decline" | "cancel" | "remove";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("invalid_connections_response");
  return value as Record<string, unknown>;
}
function identity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}
function version(value: unknown, minimum = 0): value is number {
  return Number.isInteger(value) && (value as number) >= minimum && (value as number) <= 2147483647;
}
function listedBusiness(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const { id, title } = value as Record<string, unknown>;
  return (
    typeof id === "string" &&
    /^[a-f0-9-]{36}$/i.test(id) &&
    typeof title === "string" &&
    title.length > 0 &&
    title.length <= 120
  );
}
export function readPublicPerson(value: unknown): PublicPerson {
  const row = record(value);
  const optional = (v: unknown, max: number) =>
    v === null || (typeof v === "string" && v.trim().length > 0 && v.length <= max);
  if (
    !identity(row.id) ||
    typeof row.name !== "string" ||
    !row.name.trim() ||
    row.name.length > 100 ||
    !optional(row.city, 100) ||
    !optional(row.bio, 1200) ||
    !(row.countryCode === null || isProfileCountryCode(row.countryCode)) ||
    !Array.isArray(row.skills) ||
    row.skills.length > 15 ||
    row.skills.some((s) => typeof s !== "string" || !s.trim() || s.length > 40) ||
    typeof row.workStatus !== "string" ||
    !Object.hasOwn(workStatusLabels, row.workStatus) ||
    !(row.photoVersion === null || version(row.photoVersion, 1)) ||
    !(row.coverVersion === null || version(row.coverVersion, 1)) ||
    !(
      row.mutualFriends === undefined ||
      row.mutualFriends === null ||
      version(row.mutualFriends)
    ) ||
    !(row.joinedMonth === undefined || month(row.joinedMonth)) ||
    !(row.sisterLed === undefined || typeof row.sisterLed === "boolean") ||
    !(row.business === undefined || row.business === null || listedBusiness(row.business))
  )
    throw new Error("invalid_connections_response");
  // Project a whitelist even when a transport accidentally supplies private fields.
  return {
    id: row.id,
    name: row.name,
    ...readProfileBadges(row, "invalid_connections_response"),
    city: row.city as string | null,
    countryCode: row.countryCode as string | null,
    bio: row.bio as string | null,
    skills: [...row.skills] as string[],
    workStatus: row.workStatus as WorkStatus,
    photoVersion: row.photoVersion as number | null,
    coverVersion: row.coverVersion as number | null,
    ...(row.mutualFriends === undefined
      ? {}
      : { mutualFriends: row.mutualFriends as number | null }),
    ...(row.joinedMonth === undefined ? {} : { joinedMonth: row.joinedMonth as string }),
    ...(row.sisterLed === undefined ? {} : { sisterLed: row.sisterLed as boolean }),
    ...(row.business === undefined
      ? {}
      : {
          business: row.business
            ? {
                id: (row.business as { id: string }).id,
                title: (row.business as { title: string }).title,
              }
            : null,
        }),
  };
}
export function readRelationship(value: unknown): ConnectionRelationship {
  const row = record(value);
  if (
    !identity(row.personId) ||
    !version(row.version) ||
    typeof row.status !== "string" ||
    !["none", "pending", "accepted", "declined", "cancelled", "removed"].includes(
      String(row.status),
    ) ||
    !(row.direction === null || row.direction === "incoming" || row.direction === "outgoing") ||
    !(row.id === null || identity(row.id)) ||
    (row.status === "none"
      ? row.id !== null || row.version !== 0 || row.direction !== null
      : row.id === null || row.version === 0 || row.direction === null)
  )
    throw new Error("invalid_connections_response");
  return {
    id: row.id as string | null,
    status: row.status as ConnectionRelationship["status"],
    direction: row.direction as ConnectionRelationship["direction"],
    version: row.version,
    personId: row.personId,
  };
}
export function readConnectionItem(value: unknown): ConnectionItem {
  const row = record(value),
    relationship = readRelationship(row),
    person = row.person === null ? null : readPublicPerson(row.person);
  if (relationship.status === "none" || (person && person.id !== relationship.personId))
    throw new Error("invalid_connections_response");
  return { ...relationship, person };
}
export function readProfileVisibility(value: unknown): ProfileVisibility {
  const row = record(value);
  if (typeof row.isPublic !== "boolean" || !version(row.profileVersion))
    throw new Error("invalid_connections_response");
  return { isPublic: row.isPublic, profileVersion: row.profileVersion };
}
export function publicPersonImageUrl(person: PublicPerson, kind: ProfileImageKind): string | null {
  const mediaVersion = kind === "photo" ? person.photoVersion : person.coverVersion;
  return mediaVersion === null
    ? null
    : `/api/connections/people/${encodeURIComponent(person.id)}/media/${kind}?v=${mediaVersion}`;
}
