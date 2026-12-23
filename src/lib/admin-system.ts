import { counted } from "./admin-overview";
import { numbers } from "./admin-today";
import { shortDate } from "./display-date";
import { openingWhen } from "./opening";
import {
  type SystemProblem,
  systemMoment,
  type Watched,
  type WatchedState,
  watched,
} from "./system-watch";

/**
 * "Sistem": what works, what went wrong and who leads, in one answer of /api/admin/sistem
 * (src/server/admin/system.ts).
 */
export type SystemJob = {
  label: string;
  /** Its oldest last success, so all of it has worked since; null while it waits for the first. */
  at: string | null;
  /** Why it stands; null while it works. */
  problem: string | null;
  /** Switched off in the configuration: its silence is no fault. */
  off: boolean;
};
export type AdminSystem = {
  problems: SystemProblem[];
  jobs: SystemJob[];
  /** Different faults of the last 30 days, and the newest of them. */
  faults: number;
  fault: { title: string; seen: number; lastAt: string } | null;
  /** Who got "AhiBizz je otvoren", and when the last of them did. */
  openingMails: number;
  openingMailAt: string | null;
  /** Since when the app is open, or when it opens, if the configuration has a day. */
  opening: { closed: boolean; at: string | null };
  administrators: number;
};
/** An account on "Ko vodi administraciju": it holds the administration, the founder's mark or both. */
export type Administrator = {
  id: string;
  name: string;
  email: string;
  owner: boolean;
  founder: boolean;
};

/** The rows of "Poslovi u pozadini" on Sistem, and what of the watch each of them stands for. */
const shownJobs: Record<string, readonly Watched[]> = {
  Emailovi: [
    "mail",
    "notice-mail",
    "moderation-mail",
    "approval-mail",
    "approval-review",
    "billing-reminders",
    "sponsored-mail",
  ],
  "Obavijesti na telefone": ["push", "android", "browser"],
  "Uplate iz Doda": ["billing-events", "billing-sweep"],
  "Podsjetnici za termine": ["reminders"],
};

export function systemJobs(
  states: Partial<Record<Watched, WatchedState>>,
  problems: readonly SystemProblem[],
  off: readonly Watched[],
): SystemJob[] {
  return Object.entries(shownJobs).map(([label, names]) => {
    const on = names.filter((name) => !off.includes(name));
    const worked = on
      // A sender works only when there is something to send: its last success may be days old.
      .filter((name) => watched[name].minutes !== undefined)
      .flatMap((name) => states[name]?.okAt ?? []);
    return {
      label,
      at: worked.length ? new Date(Math.min(...worked)).toISOString() : null,
      problem: problems.find(({ key }) => on.some((name) => name === key))?.detail ?? null,
      off: on.length === 0,
    };
  });
}

/** Minutes are enough, over midnight too: a job that works did so within the hour. */
export function minutesAgo(at: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  return minutes < 1 ? "upravo" : `prije ${minutes} min`;
}

export const faultSeen = ({ seen, lastAt }: { seen: number; lastAt: string }) =>
  `Viđeno ${counted(seen, ["put", "puta", "puta"])}, zadnji put ${systemMoment(lastAt)}`;

export function openingWords({ closed, at }: AdminSystem["opening"]): string {
  if (closed)
    return at ? `Otvara se ${openingWhen(Date.parse(at))}` : "Zatvorena, ulazi samo administracija";
  return at ? `Otvorena za sve od ${shortDate(at)}` : "Otvorena za sve";
}

export function readAdminSystem(value: unknown): AdminSystem {
  const system = (value ?? {}) as AdminSystem;
  numbers(system, ["faults", "openingMails", "administrators"]);
  if (
    !Array.isArray(system.problems) ||
    !Array.isArray(system.jobs) ||
    typeof system.opening?.closed !== "boolean"
  )
    throw new Error("Invalid administration system");
  return system;
}
