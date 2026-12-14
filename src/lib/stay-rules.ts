import { addDays } from "./booking-time";
import { bosnianForm, msg } from "./i18n/translate";

/*
 * House rules and the cancellation rule of a business that hosts guests (owner's decision of
 * 2026-12-12, "ok radi"; Airbnb's "Things to know" as the model). They are statements of the
 * business, not a promise of AhiBizz: the app shows them and says whose they are, and it does not
 * carry them out. AhiBizz takes no money for a stay, so nothing here speaks of money.
 */

/** Until how many days before arrival a request may be cancelled; 0 is the arrival day itself. */
export const cancelDayChoices = [0, 1, 3, 7, 14] as const;
export type CancelDays = (typeof cancelDayChoices)[number];
export const smokingChoices = ["allowed", "outside", "forbidden"] as const;
export type SmokingRule = (typeof smokingChoices)[number];
export const permissionChoices = ["allowed", "ask", "forbidden"] as const;
export type PermissionRule = (typeof permissionChoices)[number];

export const cancelNoteLength = 300;
export const extraRulesLength = 1000;

/** One business's rules for all its units. Every part is optional: null is "not entered". */
export type StayRules = {
  /** Grows with every save; 0 never stands in a stored row. */
  version: number;
  cancelDays: CancelDays | null;
  /** The business's own words beside its cancellation rule. */
  cancelNote: string | null;
  /** "14:00": guests check in from this hour. */
  checkInFrom: string | null;
  /** "10:00": guests check out by this hour. */
  checkOutUntil: string | null;
  smoking: SmokingRule | null;
  pets: PermissionRule | null;
  gatherings: PermissionRule | null;
  /** Quiet hours, both or neither. */
  quietFrom: string | null;
  quietUntil: string | null;
  /** "Dodatna pravila": the business's own words, lines kept. */
  extraRules: string | null;
};

/** The two forms the owner saves, each on its own: the rule of cancelling and the house rules. */
export type StayRulesInput =
  | {
      part: "cancellation";
      expectedVersion: number;
      cancelDays: CancelDays | null;
      cancelNote: string | null;
    }
  | ({ part: "house"; expectedVersion: number } & Pick<
      StayRules,
      | "checkInFrom"
      | "checkOutUntil"
      | "smoking"
      | "pets"
      | "gatherings"
      | "quietFrom"
      | "quietUntil"
      | "extraRules"
    >);

const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
export function isRuleClock(value: unknown): value is string {
  return typeof value === "string" && clock.test(value);
}
export function isCancelDays(value: unknown): value is CancelDays {
  return cancelDayChoices.includes(value as CancelDays);
}

/** Whether the business entered anything a guest would be shown under "Kućni red". */
export function hasHouseRules(rules: StayRules | null | undefined): rules is StayRules {
  return Boolean(
    rules &&
      (rules.checkInFrom ||
        rules.checkOutUntil ||
        rules.smoking ||
        rules.pets ||
        rules.gatherings ||
        (rules.quietFrom && rules.quietUntil) ||
        rules.extraRules),
  );
}
export function hasCancelRule(
  rules: Pick<StayRules, "cancelDays"> | null | undefined,
): rules is Pick<StayRules, "cancelDays"> & { cancelDays: CancelDays } {
  return rules?.cancelDays !== null && rules?.cancelDays !== undefined;
}

/** The cancellation rule in one sentence, for the guest; translate with `{ count: days }`. */
export function cancelRuleText(days: number) {
  if (days === 0) return msg("Otkazivanje je moguće sve do dana dolaska.");
  return bosnianForm(
    days,
    msg("Otkazivanje je moguće najkasnije {count} dan prije dolaska."),
    msg("Otkazivanje je moguće najkasnije {count} dana prije dolaska."),
    msg("Otkazivanje je moguće najkasnije {count} dana prije dolaska."),
  );
}

/** The same choice as the owner picks it from the list; translate with `{ count: days }`. */
export function cancelChoiceText(days: number) {
  if (days === 0) return msg("Do dana dolaska");
  return bosnianForm(
    days,
    msg("Najkasnije {count} dan prije dolaska"),
    msg("Najkasnije {count} dana prije dolaska"),
    msg("Najkasnije {count} dana prije dolaska"),
  );
}

/**
 * The last day on which cancelling keeps to the business's rule, as a local calendar day, and
 * whether that day is behind us on the business's own clock. The app's button does not follow
 * this: it works as it always did, and the screens only say what the business asked for.
 */
export function cancelDeadline(checkIn: string, days: number, today: string) {
  const lastDay = addDays(checkIn, -days);
  return { lastDay, passed: today > lastDay };
}

/** One line of the house rules as the guest reads it. */
export type HouseRuleLine = {
  key: "checkIn" | "checkOut" | "smoking" | "pets" | "gatherings" | "quiet";
  /** How the line reads at a glance: an hour, allowed, on agreement, or not allowed. */
  tone: "time" | "allowed" | "ask" | "forbidden";
  text: string;
  vars?: Record<string, string>;
};

const smokingTexts: Record<SmokingRule, string> = {
  allowed: msg("Pušenje je dozvoljeno"),
  outside: msg("Pušenje samo napolju"),
  forbidden: msg("Pušenje nije dozvoljeno"),
};
const petTexts: Record<PermissionRule, string> = {
  allowed: msg("Kućni ljubimci su dozvoljeni"),
  ask: msg("Kućni ljubimci uz dogovor s djelatnošću"),
  forbidden: msg("Kućni ljubimci nisu dozvoljeni"),
};
const gatheringTexts: Record<PermissionRule, string> = {
  allowed: msg("Okupljanja i slavlja su dozvoljena"),
  ask: msg("Okupljanja i slavlja uz dogovor s djelatnošću"),
  forbidden: msg("Okupljanja i slavlja nisu dozvoljena"),
};
const tones = { allowed: "allowed", outside: "ask", ask: "ask", forbidden: "forbidden" } as const;

/** What the business entered, in the order a guest reads it; a part not entered has no line. */
export function houseRuleLines(rules: StayRules | null | undefined): HouseRuleLine[] {
  if (!rules) return [];
  const lines: HouseRuleLine[] = [];
  if (rules.checkInFrom)
    lines.push({
      key: "checkIn",
      tone: "time",
      text: msg("Prijava od {time}"),
      vars: { time: rules.checkInFrom },
    });
  if (rules.checkOutUntil)
    lines.push({
      key: "checkOut",
      tone: "time",
      text: msg("Odjava do {time}"),
      vars: { time: rules.checkOutUntil },
    });
  if (rules.smoking)
    lines.push({ key: "smoking", tone: tones[rules.smoking], text: smokingTexts[rules.smoking] });
  if (rules.pets) lines.push({ key: "pets", tone: tones[rules.pets], text: petTexts[rules.pets] });
  if (rules.gatherings)
    lines.push({
      key: "gatherings",
      tone: tones[rules.gatherings],
      text: gatheringTexts[rules.gatherings],
    });
  if (rules.quietFrom && rules.quietUntil)
    lines.push({
      key: "quiet",
      tone: "time",
      text: msg("Mir od {from} do {until}"),
      vars: { from: rules.quietFrom, until: rules.quietUntil },
    });
  return lines;
}

/** The choices of the owner's form, as written in its lists. */
export const smokingChoiceLabels: Record<SmokingRule, string> = {
  allowed: msg("Dozvoljeno"),
  outside: msg("Samo napolju"),
  forbidden: msg("Nije dozvoljeno"),
};
export const permissionChoiceLabels: Record<PermissionRule, string> = {
  allowed: msg("Dozvoljeno"),
  ask: msg("Uz dogovor"),
  forbidden: msg("Nije dozvoljeno"),
};
