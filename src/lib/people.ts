import type { Locale } from "./i18n/locales";
import { msg } from "./i18n/translate";

export const workStatusLabels = {
  not_specified: msg("Nije odabrano"),
  employed: msg("Zaposlen/a"),
  self_employed: msg("Samostalni rad"),
  business_owner: msg("Vlasnik/ca djelatnosti"),
  student: msg("Student/ica"),
  seeking_work: msg("Tražim posao"),
  open_to_collaboration: msg("Otvoren/a za saradnju"),
} as const;

/** Country name in the reader's language; Bosnian keeps the names listed below. */
export function countryLabel(code: string | null | undefined, locale: Locale = "bs"): string {
  if (!code) return "";
  if (locale !== "bs")
    try {
      return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  return profileCountries.find(([known]) => known === code)?.[1] ?? code;
}
export type WorkStatus = keyof typeof workStatusLabels;
export const profileCountries = [
  ["BA", "Bosna i Hercegovina"],
  ["HR", "Hrvatska"],
  ["RS", "Srbija"],
  ["ME", "Crna Gora"],
  ["SI", "Slovenija"],
  ["MK", "Sjeverna Makedonija"],
  ["AL", "Albanija"],
  ["AT", "Austrija"],
  ["DE", "Njemačka"],
  ["CH", "Švicarska"],
  ["TR", "Turska"],
  ["NL", "Nizozemska"],
  ["BE", "Belgija"],
  ["LU", "Luksemburg"],
  ["SE", "Švedska"],
  ["NO", "Norveška"],
  ["DK", "Danska"],
  ["FI", "Finska"],
  ["FR", "Francuska"],
  ["IT", "Italija"],
  ["ES", "Španija"],
  ["GB", "Ujedinjeno Kraljevstvo"],
  ["US", "Sjedinjene Američke Države"],
  ["CA", "Kanada"],
  ["AU", "Australija"],
  ["SA", "Saudijska Arabija"],
  ["AE", "Ujedinjeni Arapski Emirati"],
  ["QA", "Katar"],
  ["KW", "Kuvajt"],
  ["EG", "Egipat"],
] as const;
export type PersonalProfileFields = {
  name: string;
  birthDate: string | null;
  city: string | null;
  countryCode: string | null;
  bio: string | null;
  skills: string[];
  workStatus: WorkStatus;
};
export type ProfileBadges = {
  verified: boolean;
  platformFounder: boolean;
  platformAdministrator: boolean;
};

export function readProfileBadges(
  row: { verified?: unknown; platformFounder?: unknown; platformAdministrator?: unknown },
  errorCode: string,
): ProfileBadges {
  for (const flag of [row.verified, row.platformFounder, row.platformAdministrator]) {
    if (flag !== undefined && typeof flag !== "boolean") throw new Error(errorCode);
  }
  // The founder mark is a role, not an identity check: it may stand without verification.
  if (row.platformAdministrator && !row.platformFounder) throw new Error(errorCode);
  return {
    verified: row.verified === true,
    platformFounder: row.platformFounder === true,
    platformAdministrator: row.platformAdministrator === true,
  };
}

export type PersonalProfile = PersonalProfileFields &
  ProfileBadges & {
    id: string;
    version: number;
    photoVersion: number | null;
    coverVersion: number | null;
    canCustomizeCover: boolean;
  };
export type ProfileImageKind = "photo" | "cover";
/** The address of the signed-in person's own picture in one of its versions; null while there is none. */
export const ownImageUrl = (accountId: string, kind: ProfileImageKind, version: number | null) =>
  version === null
    ? null
    : `/api/people/me/media/${kind}?v=${version}&accountId=${encodeURIComponent(accountId)}`;
export function profileImageUrl(profile: PersonalProfile, kind: ProfileImageKind): string | null {
  const version =
    kind === "photo"
      ? profile.photoVersion
      : profile.canCustomizeCover
        ? profile.coverVersion
        : null;
  return ownImageUrl(profile.id, kind, version);
}

const countries = new Set(
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  ),
);
export function isProfileCountryCode(value: unknown): value is string {
  return typeof value === "string" && countries.has(value);
}

/** The initials shown where a person has no picture. */
export function profileInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toLocaleUpperCase("bs-BA");
}
