import assert from "node:assert/strict";
import test from "node:test";
import { previousIs } from "../src/lib/back-navigation";
import {
  failingSince,
  placeOf,
  plainFault,
  systemProblems,
  type WatchedState,
} from "../src/lib/system-watch";
import {
  failed,
  recordFailedAnswer,
  recordFault,
  runJob,
  runMailQueue,
  tellProblems,
  unavailableCause,
  watchedNow,
  worked,
  writeFaults,
} from "../src/server/system-log";

test("a fault's cause names the kind, the database code and a known message, never a value", () => {
  assert.equal(
    unavailableCause(new Error("timeout exceeded when trying to connect")),
    "Error timeout exceeded when trying to connect",
  );
  const lock = Object.assign(new Error('canceling statement due to lock timeout on "x@y.ba"'), {
    code: "55P03",
  });
  assert.equal(unavailableCause(lock), "Error 55P03");
  assert.equal(
    unavailableCause(
      Object.assign(new Error("x@y.ba"), { code: "23505", constraint: "user_email" }),
    ),
    "Error 23505 user_email",
  );
  assert.equal(unavailableCause(new TypeError("secret user@example.com")), "TypeError");
  assert.equal(
    unavailableCause(new TypeError("Cannot read properties of undefined (reading 'title')")),
    "TypeError Cannot read properties of undefined (reading 'title')",
  );
  assert.equal(
    unavailableCause(new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } })),
    "TypeError ECONNREFUSED fetch failed",
  );
  assert.equal(
    unavailableCause(Object.assign(new Error("x"), { code: "bad code; drop" })),
    "Error",
  );
  assert.equal(unavailableCause("text"), "string");
});

test("an address keeps its words and loses what it names", () => {
  assert.equal(placeOf("/djelatnosti/pekara-amina-sarajevo?q=x"), "/djelatnosti/…");
  assert.equal(placeOf("/k/4f9aToken"), "/k/…");
  assert.equal(placeOf("/api/account/blocks/9Zk2abc?x=1"), "/api/account/blocks/…");
  assert.equal(placeOf("/administracija/opomene/nalog/9Zk2abc"), "/administracija/opomene/nalog/…");
  assert.equal(placeOf("/(public)/djelatnosti/[id]/page", true), "/(public)/djelatnosti/[id]/page");
  assert.equal(placeOf("/(tabs)/poruke/9Zk2abc", true), "/(tabs)/poruke/…");
  assert.equal(placeOf("/"), "/");
});

test("a browser's message is kept only in plain words", () => {
  assert.equal(
    plainFault("Cannot read properties of null (reading 'map')"),
    "Cannot read properties of null (reading 'map')",
  );
  assert.equal(
    plainFault(
      "Failed at https://ahibizz.com/k/abc for amra@primjer.ba, 061234567: \"Amra K.\" 'Zenica 12'\n\u0000x",
    ),
    "Failed at … for … … … … x",
  );
  assert.equal([...plainFault("š".repeat(39) + " a".repeat(300))].length, 200);
});

const minute = 60_000;
const state = (more: Partial<WatchedState>): WatchedState => ({
  since: 0,
  okAt: null,
  failures: 0,
  failingSince: null,
  cause: null,
  ...more,
});
test("a job stands when it has not succeeded in time, a sender after repeated failures", () => {
  // The clock's job: silence counts, also when it never worked at all.
  assert.equal(failingSince("push", state({ okAt: 5 * minute }), 15 * minute), null);
  assert.equal(failingSince("push", state({ okAt: 5 * minute }), 16 * minute), 5 * minute);
  assert.equal(failingSince("push", state({}), 11 * minute), 0);
  assert.equal(failingSince("billing-sweep", state({}), 39 * minute), null);
  // A sender is used only when there is something to send: silence is fine.
  assert.equal(failingSince("mail", state({ okAt: 0 }), 999 * minute), null);
  const failing = state({ failures: 3, failingSince: 0, cause: "SMTP EAUTH" });
  assert.equal(failingSince("mail", failing, 14 * minute), null);
  assert.equal(failingSince("mail", failing, 15 * minute), 0);
  assert.equal(failingSince("mail", { ...failing, failures: 2 }, 60 * minute), null);
  const problems = systemProblems({ watched: { mail: failing }, failedAnswers: 10 }, 15 * minute);
  assert.deepEqual(
    problems.map(({ key, title }) => [key, title]),
    [
      ["mail", "Slanje emailova"],
      ["answers", "Odgovori servera"],
    ],
  );
  assert.match(problems[0]?.detail ?? "", /^Ne radi od 1\. 1\. u 01:00 · SMTP EAUTH$/);
});

test("faults are gathered, written once and kept while the database is away", async (t) => {
  t.mock.method(console, "error", () => {});
  type Row = { source: string; place: string; cause: string; seen: number };
  const written: Row[][] = [];
  let down = true;
  const pool = {
    query: async (text: string, values?: unknown[]) => {
      if (down) throw new Error("Connection terminated");
      if (text.startsWith("INSERT")) written.push(JSON.parse(String(values?.[0])));
      return { rows: [] };
    },
  } as unknown as Parameters<typeof writeFaults>[0];

  await runJob("push", async () => {
    throw Object.assign(new Error("x"), { code: "57014" });
  });
  await runMailQueue("notice-mail", async () => "failed");
  recordFault("server", "Account service", "Error 55P03");
  recordFailedAnswer("GET /api/account", 503);
  await assert.rejects(writeFaults(pool));
  recordFault("server", "Account service", "Error 55P03");
  down = false;
  await writeFaults(pool);
  await writeFaults(pool);
  assert.equal(written.length, 1);
  assert.deepEqual(
    written[0]?.map((row) => [row.source, row.place, row.cause, row.seen]),
    [
      ["job", "push", "Error 57014", 1],
      ["job", "notice-mail", "One e-mail was not sent", 10],
      ["server", "Account service", "Error 55P03", 2],
      ["server", "GET /api/account", "HTTP 503", 1],
    ],
  );
  const now = watchedNow();
  assert.equal(now.failedAnswers, 1);
  assert.equal(now.watched.push?.failures, 1);
  assert.equal(now.watched["notice-mail"]?.failures, 0);
  worked("push");
  assert.equal(watchedNow().watched.push?.failures, 0);
  failed("push", "Error");
  assert.equal(watchedNow().watched.push?.failures, 1);
});

test("the administration hears of each problem once a day, of several in one notice", async () => {
  const told: unknown[][] = [];
  const pool = {
    query: async (_text: string, values: unknown[]) => {
      told.push(values);
      return { rows: [] };
    },
  } as unknown as Parameters<typeof tellProblems>[0];
  const problem = (key: string) => ({ key, title: key, detail: "" });
  const day = 86_400_000;
  await tellProblems(pool, [], day);
  await tellProblems(pool, [problem("reels"), problem("badges")], day);
  await tellProblems(pool, [problem("badges"), problem("reels")], day + minute);
  await tellProblems(pool, [problem("badges"), problem("offers")], day + 2 * minute);
  await tellProblems(pool, [problem("badges")], 2 * day);
  assert.deepEqual(told, [
    ["badges,reels", 1],
    ["offers", 1],
    ["badges", 2],
  ]);
});

test("a back link steps back only to the page shown just before", () => {
  assert.equal(previousIs("/nalog", "/nalog"), true);
  assert.equal(previousIs("/nalog", "/nalog?odjeljak=postavke"), false);
  assert.equal(previousIs("/nalog?odjeljak=postavke", "/nalog"), false);
  assert.equal(previousIs("/pretraga?q=a", "/pretraga?q=a"), true);
  assert.equal(previousIs("/nalog", "/meni"), false);
  assert.equal(previousIs("/nalog", null), false);
});
