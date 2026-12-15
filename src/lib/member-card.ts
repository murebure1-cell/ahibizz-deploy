/**
 * Membership cards (the owner's decision of 2026-12-01, board "Članske kartice"). A card shows
 * that someone is a member and which package the account holds. It is not a payment card, it
 * never says that an identity was checked or that anything is Halal, and it grants nothing: the
 * package decides what an account may do, the card only shows it. The NFC mark is drawn, no
 * chip is programmed. Scanning each other, reviews by scan and points are not built.
 */
import { msg } from "./i18n/translate";
import { isPackageId, type PackageId } from "./packages";

/** The four drawn materials. Enterprise is an offer, not a package: only the landing shows it. */
export const memberTiers = ["basic", "startup", "business", "enterprise"] as const;
export type MemberTier = (typeof memberTiers)[number];
export const memberTierNames: Record<MemberTier, string> = {
  basic: "Basic",
  startup: "Startup",
  business: "Business",
  enterprise: "Enterprise",
};
export function isMemberTier(value: unknown): value is MemberTier {
  return typeof value === "string" && (memberTiers as readonly string[]).includes(value);
}

/** Member numbers are written AB- and at least six digits: AB-000128. */
export function formatMemberNumber(value: number): string {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error("invalid_member_number");
  return `AB-${String(value).padStart(6, "0")}`;
}

/**
 * The card an account carries, by the same rule as "Moj profil" (src/server/account-overview.ts):
 * an account without a package row holds Basic, the founder shows Business, and the
 * administration account (role owner without the founder mark) carries no card.
 */
export function memberCardTier(account: {
  package: string | null;
  role: string;
  founder: boolean;
}): PackageId | null {
  if (account.founder) return "business";
  if (account.role !== "member") return null;
  return isPackageId(account.package) ? account.package : "basic";
}

/** "Moja članska kartica" in the account area. */
export const memberCardPath = "/nalog/kartica";

/** Where the QR code on the back leads: the member's public profile. */
export function memberProfileUrl(origin: string, accountId: string): string {
  return new URL(`/ljudi/${encodeURIComponent(accountId)}`, origin).toString();
}

/** The member's own card, as the account screen shows it. */
export type OwnMemberCard = {
  accountId: string;
  name: string;
  memberNumber: number;
  sinceYear: number;
  tier: PackageId;
  /** Whether the profile the QR code opens is visible to others. */
  profilePublic: boolean;
};

/** The made-up member on the landing page and in previews (the board's own example). */
export const sampleMember = {
  name: "Amra Hodžić",
  memberNumber: 128,
  sinceYear: 2026,
} as const;

export const memberCardTexts = {
  title: msg("Moja članska kartica"),
  lead: msg("Pokaži je ili podijeli profil."),
  front: msg("Prednja"),
  back: msg("Zadnja"),
  name: msg("Ime i prezime"),
  number: msg("Broj člana"),
  since: msg("Član od"),
  membership: msg("Članarina"),
  showQr: msg("Prikaži QR"),
  share: msg("Podijeli profil"),
  digitalNote: msg("Ovo je digitalna kartica."),
  privateProfile: msg(
    "Tvoj profil nije javan. Dok ga ne učiniš javnim, QR kod i link vode na stranicu koju drugi ne mogu otvoriti.",
  ),
  makePublic: msg("Podesi vidljivost profila"),
  backHint: msg("Skeniraj QR kod i otvori profil"),
  signature: msg("POTPIS"),
  sinceShort: msg("ČLAN OD"),
  legal: msg("Kartica je članska kartica AhiBizz zajednice. Nije platna kartica."),
  label: msg("Članska kartica {tier}, {name}, član od {year}."),
  qrLabel: msg("QR kod koji otvara AhiBizz profil"),
  close: msg("Zatvori"),
  open: msg("Članska kartica"),
  unavailable: msg(
    "Kartica trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.",
  ),
  noCard: msg("Nalog administracije nema člansku karticu."),
} as const;
