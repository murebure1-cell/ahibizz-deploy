import assert from "node:assert/strict";
import test from "node:test";
import {
  type AdminSystem,
  faultSeen,
  minutesAgo,
  openingWords,
  readAdminSystem,
  systemJobs,
} from "../src/lib/admin-system";
import { faultTitle, systemProblems, type WatchedState } from "../src/lib/system-watch";
import { switchedOff } from "../src/server/system-watch";

const minute = 60_000;
const now = Date.parse("2026-12-23T10:00:00Z");
const state = (more: Partial<WatchedState>): WatchedState => ({
  since: now - 60 * minute,
  okAt: null,
  failures: 0,
  failingSince: null,
  cause: null,
  ...more,
});
const worked = (minutes: number) => state({ okAt: now - minutes * minute });
const jobs = (
  watched: Parameters<typeof systemJobs>[0],
  off: Parameters<typeof systemJobs>[2] = [],
) => systemJobs(watched, systemProblems({ watched, failedAnswers: 0 }, now), off);

test("a row of Poslovi u pozadini tells the oldest last success of all it stands for", () => {
  const rows = jobs({
    "notice-mail": worked(0),
    "approval-review": worked(3),
    // The sender had nothing to send since the morning, and the browsers' never had.
    mail: worked(300),
    push: worked(1),
    reminders: worked(12),
  });
  assert.deepEqual(
    rows.map((row) => row.label),
    ["Emailovi", "Obavijesti na telefone", "Uplate iz Doda", "Podsjetnici za termine"],
  );
  assert.deepEqual(
    rows.map((row) => row.at && minutesAgo(row.at, now)),
    ["prije 3 min", "prije 1 min", null, "prije 12 min"],
  );
  assert.deepEqual(
    rows.map((row) => row.problem),
    [null, null, null, "Ne radi od 23. 12. u 10:48"],
  );
});

test("a row is red when anything it stands for has stopped, with the reason", () => {
  const smtp = state({
    okAt: null,
    failures: 3,
    failingSince: now - 20 * minute,
    cause: "SMTP EAUTH",
  });
  const [mail, phones] = jobs({ "notice-mail": worked(1), mail: smtp, push: worked(1) });
  assert.equal(mail?.problem, "Ne radi od 23. 12. u 10:40 · SMTP EAUTH");
  assert.equal(phones?.problem, null);
});

test("with billing off the Dodo row is switched off and never a false alarm", () => {
  const before = process.env.AHIBIZZ_BILLING;
  process.env.AHIBIZZ_BILLING = "off";
  try {
    const off = switchedOff();
    assert.ok(off.includes("billing-events") && off.includes("billing-sweep"));
    assert.deepEqual(
      jobs({ "notice-mail": worked(1) }, off).map((row) => row.off),
      [false, false, true, false],
    );
  } finally {
    if (before === undefined) delete process.env.AHIBIZZ_BILLING;
    else process.env.AHIBIZZ_BILLING = before;
  }
});

test("minutes stay minutes over midnight", () => {
  const midnight = Date.parse("2026-12-22T23:00:30Z");
  assert.equal(minutesAgo(new Date(midnight - 90_000).toISOString(), midnight), "prije 1 min");
  assert.equal(minutesAgo(new Date(midnight - 20_000).toISOString(), midnight), "upravo");
});

test("a fault is told in plain words, with its place", () => {
  const title = (source: string, place: string, cause: string) =>
    faultTitle({ source, place, cause });
  assert.equal(
    title("server", "GET /api/directory/businesses", "Error 57014"),
    "Server je odgovorio presporo: GET /api/directory/businesses",
  );
  assert.equal(
    title("server", "Account service", "Error timeout exceeded when trying to connect"),
    "Server je odgovorio presporo: Account service",
  );
  assert.equal(
    title("server", "GET /api/account", "HTTP 503"),
    "Server je odgovorio greškom: GET /api/account",
  );
  assert.equal(title("server", "/nalog", "TypeError"), "Greška na serveru: /nalog");
  assert.equal(
    title("job", "billing-events", "Error 57014"),
    "Posao nije uspio: Obrada uplata iz Doda",
  );
  assert.equal(title("web", "/djelatnosti/…", "TypeError"), "Greška u pregledniku: /djelatnosti/…");
  assert.equal(title("app", "/(tabs)/poruke", "TypeError"), "Greška u aplikaciji: /(tabs)/poruke");
  assert.equal(
    faultSeen({ seen: 2, lastAt: "2026-12-21T19:14:00Z" }),
    "Viđeno 2 puta, zadnji put 21. 12. u 20:14",
  );
});

test("the opening carries a day only when the configuration has one", () => {
  assert.equal(openingWords({ closed: false, at: null }), "Otvorena za sve");
  assert.equal(
    openingWords({ closed: false, at: "2026-12-06T12:10:00.000Z" }),
    "Otvorena za sve od 6. 12.",
  );
  assert.equal(openingWords({ closed: true, at: null }), "Zatvorena, ulazi samo administracija");
  assert.equal(
    openingWords({ closed: true, at: "2027-01-08T12:00:00.000Z" }),
    "Otvara se u petak, 8. 1. 2027. u 13:00",
  );
});

test("a broken answer is an error on the screen, never a zero", () => {
  const good: AdminSystem = {
    problems: [],
    jobs: [],
    faults: 0,
    fault: null,
    openingMails: 0,
    openingMailAt: null,
    opening: { closed: false, at: null },
    administrators: 1,
  };
  assert.equal(readAdminSystem(good), good);
  for (const broken of [
    null,
    {},
    { ...good, faults: undefined },
    { ...good, administrators: -1 },
    { ...good, jobs: null },
    { ...good, problems: undefined },
    { ...good, opening: undefined },
  ])
    assert.throws(() => readAdminSystem(broken));
});
