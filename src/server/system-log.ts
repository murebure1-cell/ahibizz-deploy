import type { DatabaseError, Pool } from "pg";
import {
  type SystemProblem,
  systemProblems,
  type Watched,
  type WatchedState,
} from "../lib/system-watch";
import { changesPublicReads, forgetSharedReads } from "./shared-read";

/**
 * What goes wrong in the server, in one place: each fault is counted here and written to
 * system_error (0132) once a minute, and every job says here that it worked or did not. The watch
 * over it is src/server/system-watch.ts, the page "Stanje sistema" shows it.
 */
type FaultSource = "server" | "job" | "web" | "app";
type Fault = {
  source: FaultSource;
  place: string;
  cause: string;
  version: string | null;
  seen: number;
  firstAt: number;
  lastAt: number;
};
type State = {
  faults: Map<string, Fault>;
  watched: Partial<Record<Watched, WatchedState>>;
  /** When the server answered with a status of 500 or more. */
  failedAnswers: number[];
  /** The day (UTC, counted) on which the administration was last told of a problem. */
  told: Map<string, number>;
};
// The server's start file and the pages are separate bundles in one process: they share this.
const runtime = globalThis as typeof globalThis & { __ahiSystemLog?: State };
runtime.__ahiSystemLog ??= { faults: new Map(), watched: {}, failedAnswers: [], told: new Map() };
const state = runtime.__ahiSystemLog;

/**
 * The messages that are safe to keep: the database client's own faults (a full pool, a dropped
 * connection) and the JavaScript engine's words for a mistake in our code.
 */
const knownFaults = [
  /^(timeout exceeded when trying to connect|Connection terminated( unexpectedly)?|Query read timeout|Connection terminated due to connection timeout|Cannot use a pool after calling end on the pool)$/,
  /^Cannot (read|set) properties of (undefined|null) \((reading|setting) '[\w$]{1,60}'\)$/,
  /^[\w$.()? ]{1,80} is not (a function|iterable|defined|a constructor)$/,
  /^(fetch failed|Invalid time value|Invalid array length|Maximum call stack size exceeded)$/,
];

/**
 * The cause of a fault in a form that may be kept: the error's kind, its code (e.g. 55P03 a lock
 * wait, 57014 a cancelled statement), the broken rule's name in the database, and a known message.
 * PostgreSQL's class 42 (a missing table or column) quotes only our own statement. Never the
 * message of anything else, which may carry values or addresses.
 */
export function unavailableCause(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  const word = (value: unknown) =>
    typeof value === "string" && /^[A-Za-z0-9_]{1,60}$/.test(value) ? value : "";
  return [
    error.name,
    word(code) || word((error.cause as { code?: unknown } | undefined)?.code),
    word(constraint),
    /^42[0-9A-Z]{3}$/.test(word(code)) || knownFaults.some((known) => known.test(error.message))
      ? error.message
      : "",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 240);
}

function gather(fault: Fault) {
  const key = `${fault.source}\n${fault.place}\n${fault.cause}`;
  const known = state.faults.get(key);
  if (known) {
    known.seen += fault.seen;
    known.version = fault.version;
    known.firstAt = Math.min(known.firstAt, fault.firstAt);
    known.lastAt = Math.max(known.lastAt, fault.lastAt);
  }
  // shortcut: at most 200 different faults wait for one write; in a flood the first ones tell enough.
  else if (state.faults.size < 200) state.faults.set(key, fault);
}

/** Within the table's own limits: one row it refuses would hold back every other. */
const fitted = (text: string, limit: number) => [...text].slice(0, limit).join("") || "?";
export function recordFault(
  source: FaultSource,
  place: string,
  cause: string,
  version: string | null = null,
) {
  const at = Date.now();
  gather({
    source,
    place: fitted(place, 120),
    cause: fitted(cause, 240),
    version: version && fitted(version, 40),
    seen: 1,
    firstAt: at,
    lastAt: at,
  });
}

/** A failure the server answers with "not available" (503): one log line and one fault. */
export function logUnavailable(where: string, error: unknown): void {
  const cause = unavailableCause(error);
  console.error(`${where} unavailable: ${cause}`);
  recordFault("server", where, cause);
}

/**
 * Says why a statement failed, whoever catches its error afterwards: most answers and pages only
 * say "not available". What the database refuses on purpose (a taken slot, a rule of a table or a
 * trigger) is part of the work and not a fault.
 */
export function watchPool(pool: Pool): Pool {
  return pool.on("connect", (client) => {
    const statement = () =>
      (client as { _activeQuery?: { text?: string } | null })._activeQuery?.text ?? "";
    // A change of public data is seen by everyone once it is committed (shared-read.ts).
    let changed = false;
    client.connection.prependListener("commandComplete", ({ text }: { text: string }) => {
      if (changesPublicReads(statement())) {
        changed = true;
        forgetSharedReads();
      } else if (changed && (text === "COMMIT" || text === "ROLLBACK")) {
        changed = false;
        forgetSharedReads();
      }
    });
    // Before the client's own listener, which forgets the statement.
    client.connection.prependListener("errorMessage", (error: DatabaseError) => {
      if (/^(23|P0001|28000)/.test(error.code ?? "")) return;
      recordFault("server", statement().replace(/\s+/g, " ").trim(), unavailableCause(error));
    });
  });
}

export function recordFailedAnswer(place: string, status: number) {
  state.failedAnswers.push(Date.now());
  recordFault("server", place, `HTTP ${status}`);
}

const first = (): WatchedState => ({
  since: Date.now(),
  okAt: null,
  failures: 0,
  failingSince: null,
  cause: null,
});
export function worked(name: Watched) {
  const { since } = state.watched[name] ?? first();
  state.watched[name] = { ...first(), since, okAt: Date.now() };
}
export function failed(name: Watched, cause: string) {
  const before = state.watched[name] ?? first();
  state.watched[name] = {
    ...before,
    failures: before.failures + 1,
    failingSince: before.failingSince ?? Date.now(),
    cause,
  };
  recordFault("job", name, cause);
}
/** One run of a background job. A failure is noted and never reaches the job's own clock. */
export async function runJob(name: Watched, work: () => Promise<unknown>): Promise<void> {
  // Noted before the first run ends, so a job that hangs at once is seen too.
  state.watched[name] ??= first();
  try {
    await work();
    worked(name);
  } catch (error) {
    const cause = unavailableCause(error);
    console.error(`${name} failed: ${cause}`);
    failed(name, cause);
  }
}

/**
 * How often one queued e-mail is tried before its queue gives up: 2^n minutes apart, at most six
 * hours, so about a week. The CHECK of each queue's `failures` (0132) holds the same number.
 */
export const mailTries = 40;
/** One run of a mail queue: at most ten letters, until none is waiting. */
export const runMailQueue = (name: Watched, next: () => Promise<string>) =>
  runJob(name, async () => {
    for (let count = 0; count < 10; count++) {
      const result = await next();
      if (result === "idle") return;
      // Its try is counted in its own row; why it was refused says the sender (auth/mail.ts).
      if (result === "failed") recordFault("job", name, "One e-mail was not sent");
    }
  });

const fiveMinutes = 5 * 60_000;
export function watchedNow(now = Date.now()) {
  state.failedAnswers = state.failedAnswers.filter((at) => now - at < fiveMinutes);
  const facts = { watched: state.watched, failedAnswers: state.failedAnswers.length };
  return { ...facts, problems: systemProblems(facts, now) };
}

type Query = Pick<Pool, "query">;
/** Writes what was gathered since the last write; what cannot be written waits for the next. */
export async function writeFaults(pool: Query): Promise<void> {
  const faults = [...state.faults.values()];
  state.faults.clear();
  try {
    if (faults.length)
      await pool.query(
        `INSERT INTO system_error AS e (source,place,cause,version,seen,first_at,last_at)
         SELECT source,place,cause,version,seen,first_at,last_at FROM jsonb_to_recordset($1::jsonb)
           AS f(source text,place text,cause text,version text,seen integer,first_at timestamptz,last_at timestamptz)
         ON CONFLICT (source,place,cause) DO UPDATE SET seen=e.seen+EXCLUDED.seen,
           version=EXCLUDED.version, last_at=EXCLUDED.last_at`,
        [
          JSON.stringify(
            faults.map(({ firstAt, lastAt, ...fault }) => ({
              ...fault,
              first_at: new Date(firstAt),
              last_at: new Date(lastAt),
            })),
          ),
        ],
      );
  } catch (error) {
    faults.forEach(gather);
    throw error;
  }
  // Kept 30 days after it was last seen. Reports from outside could otherwise grow without end.
  await pool.query(
    `DELETE FROM system_error WHERE last_at < now() - interval '30 days' OR (source,place,cause) IN (
       SELECT source,place,cause FROM system_error WHERE source IN ('web','app')
       ORDER BY last_at DESC OFFSET 500)`,
  );
}

/** Tells the administration, once a day for each problem: all new ones share one notice. */
export async function tellProblems(
  pool: Query,
  problems: readonly SystemProblem[],
  now = Date.now(),
): Promise<void> {
  const day = Math.floor(now / 86_400_000);
  const fresh = problems.map(({ key }) => key).filter((key) => state.told.get(key) !== day);
  if (!fresh.length) return;
  await pool.query("SELECT queue_admin_activity('problem', md5($1)::uuid, $2::integer, NULL)", [
    fresh.sort().join(),
    day,
  ]);
  for (const key of fresh) state.told.set(key, day);
}

export type SystemFault = {
  source: FaultSource;
  place: string;
  cause: string;
  version: string | null;
  seen: number;
  firstAt: string;
  lastAt: string;
};
/** The faults of the last 30 days, the latest first. */
export async function readFaults(pool: Query): Promise<SystemFault[]> {
  const { rows } = await pool.query<Omit<SystemFault, "firstAt" | "lastAt"> & { f: Date; l: Date }>(
    `SELECT source,place,cause,version,seen,first_at AS f,last_at AS l
     FROM system_error ORDER BY last_at DESC, seen DESC LIMIT 100`,
  );
  return rows.map(({ f, l, ...row }) => ({
    ...row,
    firstAt: f.toISOString(),
    lastAt: l.toISOString(),
  }));
}
