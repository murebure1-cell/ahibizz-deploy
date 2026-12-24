/**
 * What the server watches about itself (docs/ADMIN.md, "Stanje sistema"). The facts are gathered
 * by src/server/system-log.ts; here are only the names and the rules that turn them into problems.
 */
import { clockTime, shortDate } from "./display-date";

const minute = 60_000;
const names = {
  // Jobs run by the clock: after `minutes` without a success a job stands, whatever the reason.
  "notice-mail": { label: "Email s obavijestima", minutes: 10 },
  "moderation-mail": { label: "Email o opomenama i recenzijama", minutes: 10 },
  "approval-mail": { label: "Email da je nalog odobren", minutes: 10 },
  "approval-review": { label: "Email administraciji o novim nalozima", minutes: 10 },
  "billing-events": { label: "Obrada uplata iz Doda", minutes: 10 },
  "billing-sweep": { label: "Provjera članarina s Dodom", minutes: 40 },
  "billing-reminders": { label: "Podsjetnik o članarini", minutes: 10 },
  "sponsored-mail": { label: "Email o plaćenim mjestima", minutes: 10 },
  push: { label: "Slanje obavijesti na uređaje", minutes: 10 },
  reminders: { label: "Podsjetnik za termine", minutes: 10 },
  offers: { label: "Javljanje novih akcija", minutes: 10 },
  suggestions: { label: "Slanje prijedloga", minutes: 10 },
  "offer-uses": { label: "Brisanje starih kodova akcija", minutes: 10 },
  reels: { label: "Istek Reelsa", minutes: 10 },
  badges: { label: "Brojanje bedževa", minutes: 10 },
  "social-posts": { label: "Priprema objava za mreže", minutes: 40 },
  "guest-reviews": { label: "Brisanje nepotvrđenih recenzija", minutes: 10 },
  // Used only when there is something to send, so silence is fine: three failures in a row are not.
  mail: { label: "Slanje emailova" },
  android: { label: "Slanje na Android telefone" },
  browser: { label: "Slanje u preglednik" },
  address: { label: "Stranica gledana s interneta" },
} as const satisfies Record<string, { label: string; minutes?: number }>;
export type Watched = keyof typeof names;
export const watched: Record<Watched, { label: string; minutes?: number }> = names;

export type WatchedState = {
  /** The first run this process saw: a job that never succeeds is measured from it. */
  since: number;
  okAt: number | null;
  /** Failures since the last success, when they began and what the last one was. */
  failures: number;
  failingSince: number | null;
  cause: string | null;
};
export type SystemFacts = {
  watched: Partial<Record<Watched, WatchedState>>;
  /** Answers with a status of 500 or more in the last five minutes. */
  failedAnswers: number;
};
export type SystemProblem = { key: string; title: string; detail: string };

export const systemRules = { failures: 3, failingMinutes: 15, failedAnswers: 10 } as const;

/** "23. 12. u 10:05", in Sarajevo. */
export function systemMoment(at: number | string): string {
  const moment = new Date(at).toISOString();
  return `${shortDate(moment)} u ${clockTime(moment)}`;
}

/** Since when it does not work, or null while it does. */
export function failingSince(name: Watched, state: WatchedState, now: number): number | null {
  const { minutes } = watched[name];
  if (minutes !== undefined) {
    const last = state.okAt ?? state.since;
    return now - last > minutes * minute ? last : null;
  }
  return state.failures >= systemRules.failures &&
    state.failingSince !== null &&
    now - state.failingSince >= systemRules.failingMinutes * minute
    ? state.failingSince
    : null;
}

export function systemProblems(facts: SystemFacts, now: number): SystemProblem[] {
  const problems: SystemProblem[] = [];
  for (const [key, state] of Object.entries(facts.watched) as [Watched, WatchedState][]) {
    const since = failingSince(key, state, now);
    if (since !== null)
      problems.push({
        key,
        title: watched[key].label,
        detail: `Ne radi od ${systemMoment(since)}${state.cause ? ` · ${state.cause}` : ""}`,
      });
  }
  if (facts.failedAnswers >= systemRules.failedAnswers)
    problems.push({
      key: "answers",
      title: "Odgovori servera",
      detail: `Greška ${facts.failedAnswers} puta u zadnjih pet minuta`,
    });
  return problems;
}

const faultSources: Record<string, string> = {
  job: "Posao nije uspio",
  web: "Greška u pregledniku",
  app: "Greška u aplikaciji",
};
/** What a fault was and where, in plain words; its cause stands beside it on "Stanje sistema". */
export function faultTitle({
  source,
  place,
  cause,
}: {
  source: string;
  place: string;
  cause: string;
}): string {
  const what =
    faultSources[source] ??
    // The database gave up on a statement (57014) or a lock (55P03) that took too long.
    (/57014|55P03|timeout/i.test(cause)
      ? "Server je odgovorio presporo"
      : cause.startsWith("HTTP ")
        ? "Server je odgovorio greškom"
        : "Greška na serveru");
  return `${what}: ${watched[place as Watched]?.label ?? place}`;
}

/** Addresses under these first words name no person, business or article in their other words. */
const plainBranches = ["api", "administracija", "nalog", "naplata", "sadrzaj"];
/**
 * An address without what it names: "/djelatnosti/…", "/api/account/blocks/…"; ids, names and
 * search words never reach the log. The parts of a route pattern ("[id]", "(tabs)") stay, and
 * with `pattern` (the app names its screens so) every plain word does.
 */
export function placeOf(path: string, pattern = false): string {
  const parts = (path.split(/[?#]/, 1)[0] ?? "").split("/").filter(Boolean);
  const plain = pattern || plainBranches.includes(parts[0] ?? "");
  const kept = parts.map((part, index) =>
    /^(?:\[{1,2}(?:\.{3})?[a-z]+\]{1,2}|\([a-z]+\))$/i.test(part) ||
    ((index === 0 || plain) && /^[a-z][a-z-]{0,39}$/.test(part))
      ? part
      : "…",
  );
  return `/${kept.join("/")}`.slice(0, 100);
}

/**
 * What a browser or the app says about its own fault, in plain words only: such a message may
 * quote anything, so what is quoted, an address, an e-mail or a long number is left out.
 */
export function plainFault(text: string, limit = 200): string {
  const plain = text
    // Lone halves of a character would make the whole write unreadable to the database.
    .replace(/[\p{Cc}\p{Cs}\s]+/gu, " ")
    .replace(/"[^"]*"/g, "…")
    .replace(/'([^']*)'/g, (quoted, inside: string) =>
      /^[\w$.]{1,40}$/.test(inside) ? quoted : "…",
    )
    .replace(/\S*:\/\/\S*/g, "…")
    .replace(/\S*@\S*/g, "…")
    .replace(/\S*\d{4,}\S*/g, "…")
    .replace(/\S{40,}/g, "…")
    .trim();
  return [...plain].slice(0, limit).join("");
}
