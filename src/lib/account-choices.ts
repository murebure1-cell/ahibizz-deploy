/**
 * What others see on the public person profile, which kinds of push and e-mail the person wants,
 * and whether the options for sisters are shown. The last one only shows options; it grants and checks nothing.
 */
export type AccountChoices = {
  showCity: boolean;
  showFriendCount: boolean;
  pushMessages: boolean;
  pushBookings: boolean;
  pushReels: boolean;
  /** Friend requests and their acceptance (migration 0082). */
  pushConnections: boolean;
  /** New offers of followed businesses and of businesses in the person's city (migration 0103). */
  pushOffers: boolean;
  sistersBenefits: boolean;
  /** "Nova poruka" by e-mail, when a message stays unread (migration 0077). */
  emailMessages: boolean;
  /** "Nova recenzija" by e-mail to the owner of the business. */
  emailReviews: boolean;
};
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
] as const satisfies readonly (keyof AccountChoices)[];

export function readAccountChoices(value: unknown): AccountChoices {
  const row = value as Record<string, unknown> | null;
  if (!row || typeof row !== "object" || accountChoiceKeys.some((k) => typeof row[k] !== "boolean"))
    throw new Error("invalid_account_choices");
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
