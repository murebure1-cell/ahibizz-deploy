/**
 * What others see on the public person profile, which kinds of push and e-mail the person wants,
 * whether the options for sisters are shown, and how the app addresses the person. The last two only
 * show options or wording; they grant and check nothing.
 */
export type AddressAs = "brat" | "sestra";
export const addressAsValues = ["brat", "sestra"] as const satisfies readonly AddressAs[];
/** What the person is here for, from the first entry's "Šta tražiš u AhiBizzu?" (migration 0126). */
export type Seeking = "services" | "job" | "business";
export const seekingValues = ["services", "job", "business"] as const satisfies readonly Seeking[];

export type AccountChoices = {
  showCity: boolean;
  showFriendCount: boolean;
  pushMessages: boolean;
  pushBookings: boolean;
  pushReels: boolean;
  /** Friend requests and their acceptance (migration 0082). */
  pushConnections: boolean;
  /** New offers in the person's city (migration 0103). */
  pushOffers: boolean;
  sistersBenefits: boolean;
  /** "Nova poruka" by e-mail, when a message stays unread (migration 0077). */
  emailMessages: boolean;
  /** "Nova recenzija" by e-mail to the owner of the business. */
  emailReviews: boolean;
  /** "Novi na AhiBizzu": the Friday suggestion (columns of 0120, sent since 0139). */
  pushNews: boolean;
  /** "Nalog i sigurnost": the push about the account's own businesses; e-mails always go. */
  pushAccount: boolean;
  /** "Tražiš li…", "Sačuvane djelatnosti" (offers and reels) and "Tvoja sedmica" (migration 0139). */
  pushServices: boolean;
  pushSaved: boolean;
  pushWeek: boolean;
  /** Whether the public profile counts her reviews, her reels, and shows her badges. */
  showReviews: boolean;
  showReels: boolean;
  showBadges: boolean;
  /** "Brat" or "sestra", asked at sign-up (migration 0111); null until chosen. */
  addressAs: AddressAs | null;
  /** Any of the three, each once, in the order given; empty until answered. */
  seeking: Seeking[];
};
/** The choices of migrations 0120 and 0139; a server from before sends none of them, and all are on. */
const laterChoiceKeys = [
  "pushNews",
  "pushAccount",
  "pushServices",
  "pushSaved",
  "pushWeek",
  "showReviews",
  "showReels",
  "showBadges",
] as const;
export const accountChoiceKeys = [
  "showCity",
  "showFriendCount",
  "pushMessages",
  "pushBookings",
  "pushReels",
  "pushConnections",
  "pushOffers",
  "sistersBenefits",
  "emailMessages",
  "emailReviews",
  ...laterChoiceKeys,
] as const satisfies readonly Exclude<keyof AccountChoices, "addressAs" | "seeking">[];

/** "brat", "sestra" or null; undefined for anything else. */
export const readAddressAs = (value: unknown): AddressAs | null | undefined =>
  value === null
    ? null
    : (addressAsValues as readonly unknown[]).includes(value)
      ? (value as AddressAs)
      : undefined;

/** Up to three known values, none twice; undefined for anything else. */
export const readSeeking = (value: unknown): Seeking[] | undefined =>
  Array.isArray(value) &&
  value.every((item) => (seekingValues as readonly unknown[]).includes(item)) &&
  new Set(value).size === value.length
    ? (value as Seeking[])
    : undefined;

export function readAccountChoices(value: unknown): AccountChoices {
  const row = value as Record<string, unknown> | null;
  // An older server sends no addressAs: not chosen yet.
  const addressAs =
    row && typeof row === "object" ? readAddressAs(row.addressAs ?? null) : undefined;
  if (
    !row ||
    typeof row !== "object" ||
    accountChoiceKeys.some((k) =>
      row[k] === undefined && (laterChoiceKeys as readonly string[]).includes(k)
        ? false
        : typeof row[k] !== "boolean",
    ) ||
    addressAs === undefined
  )
    throw new Error("invalid_account_choices");
  // A server from before migration 0126 sends no seeking: not answered yet.
  const seeking = readSeeking(row.seeking ?? []);
  if (!seeking) throw new Error("invalid_account_choices");
  return {
    showCity: row.showCity as boolean,
    showFriendCount: row.showFriendCount as boolean,
    pushMessages: row.pushMessages as boolean,
    pushBookings: row.pushBookings as boolean,
    pushReels: row.pushReels as boolean,
    pushConnections: row.pushConnections as boolean,
    pushOffers: row.pushOffers as boolean,
    sistersBenefits: row.sistersBenefits as boolean,
    emailMessages: row.emailMessages as boolean,
    emailReviews: row.emailReviews as boolean,
    pushNews: row.pushNews !== false,
    pushAccount: row.pushAccount !== false,
    pushServices: row.pushServices !== false,
    pushSaved: row.pushSaved !== false,
    pushWeek: row.pushWeek !== false,
    showReviews: row.showReviews !== false,
    showReels: row.showReels !== false,
    showBadges: row.showBadges !== false,
    addressAs,
    seeking,
  };
}

/** Reads or changes the signed-in account's choices; the account id guards against a switch. */
export async function accountChoicesRequest(
  accountId: string,
  change?: Partial<AccountChoices>,
  signal?: AbortSignal,
): Promise<AccountChoices> {
  const response = await fetch("/api/account/choices", {
    method: change ? "PATCH" : "GET",
    cache: "no-store",
    credentials: "same-origin",
    signal,
    headers: {
      "X-AhiBizz-Account-ID": accountId,
      ...(change ? { "Content-Type": "application/json" } : {}),
    },
    ...(change ? { body: JSON.stringify(change) } : {}),
  });
  if (!response.ok) throw new Error(`account_choices_${response.status}`);
  return readAccountChoices(await response.json());
}
