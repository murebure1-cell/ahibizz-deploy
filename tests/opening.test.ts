import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import { frontPage } from "../src/lib/front-page";
import {
  administrationSignInPath,
  appSections,
  beforeOpening,
  closedUntilOpening,
  countdownParts,
  dayWord,
  entersBeforeOpening,
  hourWord,
  isAppPath,
  type OpeningVisitor,
  openBeforeOpening,
  openingAt,
  openingMoment,
  openingPlace,
  openingSignIn,
  openingState,
  openingWhen,
  readOpening,
  returnPath,
  sentWhileClosed,
} from "../src/lib/opening";
import { proxy } from "../src/proxy";

const day = "2026-12-02T12:00:00+01:00";
const moment = Date.parse(day);

test("the opening is a full instant with its offset, or nothing", () => {
  assert.equal(readOpening(day), moment);
  assert.equal(readOpening("2026-12-02T11:00:00Z"), moment);
  assert.equal(readOpening(" 2026-12-02T12:00+01:00 "), moment);
  for (const bad of [
    null,
    undefined,
    "",
    "2026-12-02",
    "2026-12-02T12:00:00",
    "2. 12. 2026. u 12:00",
    "2026-13-40T12:00:00Z",
    "sutra",
  ])
    assert.equal(readOpening(bad), null);
});

test("the server setting takes the place of the kept day, and can switch the page off", () => {
  assert.equal(openingMoment(undefined, null), null);
  assert.equal(openingMoment(undefined, day), moment);
  assert.equal(openingMoment("2026-12-05T08:00:00+01:00", day), Date.parse("2026-12-05T07:00:00Z"));
  assert.equal(openingMoment("off", day), null);
  assert.equal(openingMoment(" OFF ", day), null);
  // A setting that is not an instant is not a decision: the kept day stands.
  assert.equal(openingMoment("uskoro", day), moment);
  assert.equal(openingMoment("", null), null);
  assert.equal(beforeOpening(moment, moment - 1), true);
  assert.equal(beforeOpening(moment, moment), false);
  assert.equal(beforeOpening(null, 0), false);
});

test("the day kept in the code is either absent or a readable instant", () => {
  // A typing mistake there would silently leave the app open or closed.
  assert.ok(openingAt === null || readOpening(openingAt) !== null);
  assert.equal(typeof closedUntilOpening, "boolean");
});

test("without a day the app is closed until the owner opens it, and a day opens it by itself", () => {
  const now = moment - 1000;
  // No day: closed only while the code says so, with nothing to count down to.
  assert.deepEqual(openingState(undefined, now, null, true), { closed: true, opensAt: null });
  assert.deepEqual(openingState("", now, null, true), { closed: true, opensAt: null });
  assert.deepEqual(openingState("uskoro", now, null, true), { closed: true, opensAt: null });
  assert.deepEqual(openingState(undefined, now, null, false), { closed: false });
  // "off" on the server opens the app without a new build, whatever the code keeps.
  assert.deepEqual(openingState("off", now, null, true), { closed: false });
  assert.deepEqual(openingState(" OFF ", now, day, true), { closed: false });
  // "closed" on the server closes it without a day, whatever the code keeps.
  assert.deepEqual(openingState("closed", now, null, false), { closed: true, opensAt: null });
  assert.deepEqual(openingState(" Closed ", moment + 1, day, false), {
    closed: true,
    opensAt: null,
  });
  // A day, kept or set on the server, closes until that moment and then opens by itself.
  assert.deepEqual(openingState(undefined, now, day, false), { closed: true, opensAt: moment });
  assert.deepEqual(openingState(day, now, null, true), { closed: true, opensAt: moment });
  assert.deepEqual(openingState(day, moment, null, true), { closed: false });
  assert.deepEqual(openingState(undefined, moment + 1, day, true), { closed: false });
  // What the code keeps today decides when nothing is passed.
  assert.deepEqual(
    openingState(undefined, now),
    openingState(undefined, now, openingAt, closedUntilOpening),
  );
});

test("only the administration enters the app while it is closed", () => {
  const approved = { approval: "approved", emailVerified: true };
  assert.equal(entersBeforeOpening({ ...approved, role: "owner", founder: false }), true);
  // The owner's personal account after he handed administration over.
  assert.equal(entersBeforeOpening({ ...approved, role: "member", founder: true }), true);
  for (const other of [
    null,
    {},
    { ...approved, role: "member", founder: false },
    { ...approved, role: "member" },
    { approval: "pending", emailVerified: true, role: "owner", founder: true },
    { approval: "suspended", emailVerified: true, role: "owner", founder: false },
    { approval: "approved", emailVerified: false, role: "owner", founder: true },
    // Only the values a database row holds count, never something that merely looks true.
    { ...approved, role: "Owner", founder: "true" },
    { approval: "approved", emailVerified: "true", role: "owner" },
  ])
    assert.equal(entersBeforeOpening(other), false, JSON.stringify(other));
});

const openPages = [
  "/",
  "/ekosistem",
  "/zajednica",
  "/investment",
  "/prijava",
  "/registracija",
  "/zaboravljena-lozinka",
  "/nova-lozinka",
  "/privatnost",
  "/pravila-zajednice",
  "/brisanje-naloga",
  "/jezik",
  "/pomoc",
  "/o-nama",
  "/instaliraj",
  "/uskoro",
];
const appPages = [
  "/pocetna",
  "/pretraga",
  "/mapa",
  "/djelatnosti/89228c8a-5f41-4683-8607-8aed19eec875",
  "/reels",
  "/reels/89228c8a-5f41-4683-8607-8aed19eec875",
  "/story/89228c8a-5f41-4683-8607-8aed19eec875",
  "/blog",
  "/ljudi",
  "/meni",
  "/podrzi",
  "/nalog",
  "/nalog/obavijesti",
  "/nalog/aplikacija",
  // An unknown address under a section of the app is still the app's: "Uskoro otvaramo".
  "/nalog/xyz",
  "/naplata",
  "/naplata/placanje",
  "/administracija",
  "/sadrzaj/clanci",
  // The app's own "AHI Investment" screen is a page of the app; only the public page is open.
  "/ahi-investment",
  "/administracija/investitori",
];
/** Addresses that are no page at all: "not found" with a 404, never "Uskoro otvaramo". */
const unknownPages = [
  "/nepostojeca-xyz",
  "/o-nama-lazna",
  "/prijava-lazna",
  "/nalozi",
  "/ekosistemi",
  "/investments",
  "/pocetna-lazna",
  "/wp-login.php/x",
];

test("the presentation, signing in and joining stay reachable while the app is closed", () => {
  for (const path of openPages) assert.equal(openBeforeOpening(path), true, path);
  for (const path of appPages) assert.equal(openBeforeOpening(path), false, path);
  for (const path of unknownPages) assert.equal(openBeforeOpening(path), false, path);
  for (const path of appPages) assert.equal(isAppPath(path), true, path);
  for (const path of unknownPages) assert.equal(isAppPath(path), false, path);
  // The front address is the landing page for a browser only: for the installed app and in the
  // Play edition it is the directory home.
  assert.equal(openBeforeOpening("/", { installedApp: true, playEdition: false }), false);
  assert.equal(openBeforeOpening("/", { installedApp: false, playEdition: true }), false);
  assert.equal(openBeforeOpening("/prijava", { installedApp: true, playEdition: true }), true);
});

test("the closed app sends nobody in a circle", () => {
  const visitors: OpeningVisitor[] = ["guest", "member", "administration"];
  const browser = { installedApp: false, playEdition: false };
  /** The pages a visitor passes on the way from an address, ending on the one that is shown. */
  const walk = (visitor: OpeningVisitor, start: string, front = browser) => {
    const passed = [start];
    for (;;) {
      const place = openingPlace(passed.at(-1) ?? "", front);
      // An interface under /api is not a page: the opening leaves it alone.
      const on = place ? sentWhileClosed(place, visitor) : null;
      if (on === null) return passed;
      assert.ok(!passed.includes(on), `${visitor} from ${start}: ${[...passed, on].join(" -> ")}`);
      passed.push(on);
    }
  };
  const ends = (visitor: OpeningVisitor, start: string, front = browser) =>
    walk(visitor, start, front).at(-1);

  // A guest: the presentation and the auth pages are shown, the app leads to the page.
  for (const path of openPages) assert.deepEqual(walk("guest", path), [path], path);
  for (const path of appPages) assert.deepEqual(walk("guest", path), [path, "/uskoro"], path);
  // A signed-in person: the same, except that the front address is not a landing page for her.
  for (const path of openPages.filter((path) => path !== "/"))
    assert.deepEqual(walk("member", path), [path], path);
  assert.deepEqual(walk("member", "/"), ["/", "/uskoro"]);
  for (const path of appPages) assert.deepEqual(walk("member", path), [path, "/uskoro"], path);
  // The administration: everything as with the app open, and never held at the page.
  for (const path of [...openPages, ...appPages].filter((path) => path !== "/uskoro"))
    assert.deepEqual(walk("administration", path), [path], path);
  assert.deepEqual(walk("administration", "/uskoro"), ["/uskoro", "/pocetna"]);
  // An address that is no page reaches "not found", whoever asks.
  for (const visitor of visitors)
    for (const path of unknownPages)
      assert.deepEqual(walk(visitor, path), [path], `${visitor} ${path}`);
  // The interfaces are never touched, whoever asks.
  for (const visitor of visitors)
    for (const path of ["/api/auth/sign-out", "/api/auth/callback/google", "/api/account", "/api"])
      assert.deepEqual(walk(visitor, path), [path], `${visitor} ${path}`);
  // The installed app and the Play edition follow the same rule: their front address is the app.
  for (const front of [
    { installedApp: true, playEdition: false },
    { installedApp: false, playEdition: true },
  ]) {
    assert.equal(ends("guest", "/", front), "/uskoro");
    assert.equal(ends("member", "/", front), "/uskoro");
    assert.equal(ends("administration", "/", front), "/");
    assert.equal(ends("guest", "/prijava", front), "/prijava");
  }
  // The front page decides by lib/front-page.ts; it must agree with the rule above.
  for (const visitor of visitors)
    for (const installedApp of [false, true])
      for (const playEdition of [false, true]) {
        const front = { installedApp, playEdition };
        const page = frontPage({
          ...front,
          signedIn: visitor !== "guest",
          closed: visitor !== "administration",
        });
        const place = openingPlace("/", front);
        assert.ok(place);
        assert.equal(
          page === "opening",
          sentWhileClosed(place, visitor) === "/uskoro",
          `${visitor} ${JSON.stringify(front)}`,
        );
      }
});

test("every page of the app stands behind the gate, and no open page does", () => {
  const app = join(import.meta.dirname, "..", "src", "app");
  const gated = ["(public)", "(viewer)"];
  // The gate itself: the layout of each group asks before it draws anything.
  for (const group of gated)
    assert.match(
      readFileSync(join(app, group, "layout.tsx"), "utf8"),
      /await requireOpen\(\);/,
      group,
    );
  const pages: { group: string; path: string; file: string }[] = [];
  const read = (directory: string, segments: string[]) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) read(join(directory, entry.name), [...segments, entry.name]);
      else if (entry.name === "page.tsx") {
        const route = segments.filter((segment) => !/^\(.*\)$/.test(segment));
        pages.push({
          group: segments[0] ?? "",
          path: `/${route.join("/")}`,
          file: join(directory, entry.name),
        });
      }
    }
  };
  read(app, []);
  assert.ok(pages.length > 40);
  // The sections of the app the curtain knows are exactly the folders of the gated groups.
  const sections = gated
    .flatMap((group) =>
      readdirSync(join(app, group), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name),
    )
    .filter((name, index, all) => all.indexOf(name) === index)
    .sort();
  assert.deepEqual([...appSections].sort(), sections);
  for (const page of pages) {
    const open = openBeforeOpening(page.path);
    assert.equal(
      gated.includes(page.group),
      !open,
      `${page.path} in ${page.group}: an open page must stand outside the gated groups, and a page of the app inside one`,
    );
  }
  // The layout alone is not enough: the framework draws a layout and its page side by side, so
  // each page of the app asks the gate itself, first thing in the function it exports. The
  // local preview pages (razvoj-pregled) are absent from the repository and from production.
  for (const page of pages) {
    if (!gated.includes(page.group) || page.path.startsWith("/razvoj-pregled")) continue;
    const source = readFileSync(page.file, "utf8").split(/\r?\n/);
    const start = source.findIndex((line) => line.startsWith("export default async function "));
    // The line that opens the function's body is the one that closes its parameters.
    const body = source.findIndex((line, index) => index >= start && line.endsWith(") {"));
    // The pages of web billing do not exist while billing is off: they answer "not found"
    // first, as before they were built, and ask the gate on the very next line.
    const billingFirst =
      (page.path === "/naplata" || page.path.startsWith("/naplata/")) &&
      source[body + 1]?.trim() === "if (!billingConfiguration()) notFound();";
    assert.equal(
      start >= 0 && body >= 0 && source[body + (billingFirst ? 2 : 1)]?.trim(),
      "await requireOpen();",
      `${page.path}: the page must call requireOpen() before anything else`,
    );
  }
  // A group holds either open pages or pages of the app, so a move inside one never skips the
  // gate; a nested layout of its own could not weaken that.
  assert.equal(existsSync(join(app, "(otvoreno)", "layout.tsx")), true);
  assert.deepEqual(
    pages
      .filter((page) => page.group === "(otvoreno)")
      .map((page) => page.path)
      .sort(),
    openPages
      .filter((path) => !["/", "/ekosistem", "/zajednica", "/investment", "/uskoro"].includes(path))
      .sort(),
  );
});

test("the way on from the page is a path on this site and never the page itself", () => {
  assert.equal(returnPath("/pretraga?q=burek"), "/pretraga?q=burek");
  assert.equal(returnPath("/djelatnosti/abc"), "/djelatnosti/abc");
  // A letter outside plain ASCII arrives the way a browser writes it in an address.
  assert.equal(returnPath("/pretraga?q=%C4%87evapi"), "/pretraga?q=%C4%87evapi");
  for (const bad of [
    "/",
    "/uskoro",
    "/uskoro?od=%2F",
    "//drugi.example/put",
    "/\\drugi.example",
    "/put\\drugi.example",
    "https://drugi.example/",
    "pretraga",
    "/put s razmakom",
    // It goes into a redirect: nothing a header cannot carry, and no new line.
    "/pretraga?q=ćevapi",
    "/pretraga\r\nSet-Cookie: a=b",
    "/pretraga\u0000",
    ["/pretraga"],
    undefined,
    `/${"a".repeat(600)}`,
  ])
    assert.equal(returnPath(bad), null, String(bad));
});

test("sign-in on the page keeps the way back, and the administration gets its own form", () => {
  assert.equal(openingSignIn(null), "/prijava");
  assert.equal(openingSignIn("/pretraga?q=burek"), "/prijava?nastavi=%2Fpretraga%3Fq%3Dburek");
  assert.equal(openingSignIn("/nalog"), "/prijava?nastavi=%2Fnalog");
  // Nothing else links to the administration's form while the app is closed.
  for (const own of [
    "/administracija",
    "/administracija?odjeljak=nalozi",
    "/administracija/zahtjevi",
    "/administracija/investitori",
    "/sadrzaj",
    "/sadrzaj/clanci",
  ])
    assert.equal(openingSignIn(own), administrationSignInPath, own);
  assert.equal(administrationSignInPath, "/prijava?administracija=1");
  // The form itself stays open, and an address that only looks alike gets the ordinary one.
  assert.equal(openBeforeOpening("/prijava"), true);
  assert.equal(openingSignIn("/administracija-lazna"), "/prijava?nastavi=%2Fadministracija-lazna");
  assert.equal(openingSignIn("/sadrzaji"), "/prijava?nastavi=%2Fsadrzaji");
});

test("the time left is split into days, hours, minutes and seconds", () => {
  assert.deepEqual(countdownParts(6 * 86_400 + 11 * 3600 + 42 * 60 + 57), {
    days: 6,
    hours: 11,
    minutes: 42,
    seconds: 57,
  });
  assert.deepEqual(countdownParts(59), { days: 0, hours: 0, minutes: 0, seconds: 59 });
  for (const none of [0, -5, Number.NaN])
    assert.deepEqual(countdownParts(none), { days: 0, hours: 0, minutes: 0, seconds: 0 });
});

test("the words under the numbers follow Bosnian counting", () => {
  const days = [1, 2, 4, 5, 11, 21, 22, 30].map((count) => dayWord(count));
  assert.deepEqual(days, [
    "{count|dan|dan}",
    "{count|dana|dana}",
    "{count|dana|dana}",
    "{count|dana|dana}",
    "{count|dana|dana}",
    "{count|dan|dan}",
    "{count|dana|dana}",
    "{count|dana|dana}",
  ]);
  const hours = [0, 1, 2, 4, 5, 11, 12, 21, 23].map((count) => hourWord(count));
  assert.deepEqual(hours, [
    "{count|sati|sati}",
    "{count|sat|sat}",
    "{count|sata|sata}",
    "{count|sata|sata}",
    "{count|sati|sati}",
    "{count|sati|sati}",
    "{count|sati|sati}",
    "{count|sat|sat}",
    "{count|sata|sata}",
  ]);
});

test("the day of opening is told on Sarajevo's clock, in Bosnian by hand", () => {
  assert.equal(openingWhen(moment), "u srijedu, 2. 12. 2026. u 12:00");
  // Late evening in UTC is already the next day in Sarajevo.
  assert.equal(openingWhen(Date.parse("2026-12-05T23:30:00Z")), "u nedjelju, 6. 12. 2026. u 00:30");
  assert.equal(
    openingWhen(Date.parse("2026-06-01T07:05:00Z")),
    "u ponedjeljak, 1. 6. 2026. u 09:05",
  );
  assert.match(openingWhen(moment, "en"), /Wednesday.*December.*2026.*12:00/);
  assert.match(openingWhen(moment, "de"), /Mittwoch.*Dezember.*2026.*12:00/);
  assert.equal(openingWhen(Number.NaN), "—");
});

test("while the app is closed a visitor without a session is sent to the page", () => {
  const setting = process.env.AHIBIZZ_OPENING_AT;
  const request = (path: string, cookie?: string) =>
    new NextRequest(`http://127.0.0.1:3000${path}`, cookie ? { headers: { cookie } } : undefined);
  /**
   * Where a response sends the visitor, or null when it lets the request through. Here the
   * address is still a full one; that it leaves a running server as a path, also behind the
   * ingress guard, is what scripts/smoke-routes.mjs checks.
   */
  const sent = (response: Response) => {
    // Never a page shown in place of another: see the note in src/proxy.ts.
    assert.equal(response.headers.get("x-middleware-rewrite"), null);
    const location = response.headers.get("location");
    if (location === null) return null;
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const target = new URL(location);
    assert.equal(target.pathname, "/uskoro");
    return target.searchParams;
  };
  try {
    // Ten minutes from now.
    process.env.AHIBIZZ_OPENING_AT = new Date(Date.now() + 600_000)
      .toISOString()
      .replace(/\.\d+Z$/, "Z");
    const veiled = sent(proxy(request("/pretraga?q=burek")));
    assert.equal(veiled?.get("od"), "/pretraga?q=burek");
    assert.equal(veiled?.toString(), "od=%2Fpretraga%3Fq%3Dburek");
    assert.equal(sent(proxy(request("/djelatnosti/abc")))?.get("od"), "/djelatnosti/abc");
    assert.equal(sent(proxy(request("/pretraga?q=ćevapi")))?.get("od"), "/pretraga?q=%C4%87evapi");
    // The installed app's front address is the directory home, and needs no mention; neither
    // does an address too long to carry.
    assert.equal(sent(proxy(request("/?source=pwa")))?.toString(), "");
    assert.equal(sent(proxy(request("/?source=web&source=pwa")))?.toString(), "");
    assert.equal(sent(proxy(request(`/pretraga?q=${"a".repeat(600)}`)))?.toString(), "");
    // Accounts and administration are pages of the app now: a guest signs in from the page.
    assert.equal(sent(proxy(request("/nalog")))?.get("od"), "/nalog");
    assert.equal(sent(proxy(request("/administracija")))?.get("od"), "/administracija");
    assert.equal(sent(proxy(request("/pocetna")))?.get("od"), "/pocetna");
    assert.equal(sent(proxy(request("/nalog/xyz")))?.get("od"), "/nalog/xyz");
    // The landing page and the pages beside it, the open pages and the page itself pass
    // untouched. So does a session cookie, in either of its names: whose it is, and whether
    // it enters, is decided by the server at the page (server/opening-gate.ts).
    for (const passing of [
      proxy(request("/pretraga", "better-auth.session_token=abc")),
      proxy(request("/pretraga", "__Secure-better-auth.session_token=abc")),
      proxy(request("/")),
      proxy(request("/?source=web")),
      proxy(request("/ekosistem")),
      proxy(request("/zajednica")),
      proxy(request("/investment")),
      proxy(request("/prijava")),
      proxy(request("/prijava?administracija=1")),
      proxy(request("/registracija")),
      proxy(request("/pomoc")),
      proxy(request("/o-nama")),
      proxy(request("/privatnost")),
      proxy(request("/uskoro")),
      proxy(request("/uskoro?od=%2Fpretraga")),
      // No page at all: through to "not found" and its 404, never to the curtain.
      proxy(request("/nepostojeca-xyz")),
      proxy(request("/o-nama-lazna")),
      proxy(request(`/${"a".repeat(600)}`)),
    ]) {
      assert.equal(sent(passing), null);
      assert.equal(passing.headers.get("x-middleware-next"), "1");
    }

    // The day has come, or the page is switched off: nobody is sent anywhere.
    process.env.AHIBIZZ_OPENING_AT = new Date(Date.now() - 1000)
      .toISOString()
      .replace(/\.\d+Z$/, "Z");
    assert.equal(sent(proxy(request("/pretraga"))), null);
    process.env.AHIBIZZ_OPENING_AT = "off";
    assert.equal(sent(proxy(request("/pretraga"))), null);
    // Without the setting, what the code keeps decides: a day, or closed until the opening.
    delete process.env.AHIBIZZ_OPENING_AT;
    const kept = openingState(undefined, Date.now());
    assert.equal(sent(proxy(request("/pretraga"))) !== null, kept.closed);
    assert.equal(sent(proxy(request("/"))), null);
    process.env.AHIBIZZ_OPENING_AT = "closed";
    assert.equal(sent(proxy(request("/pretraga")))?.get("od"), "/pretraga");
    assert.equal(sent(proxy(request("/"))), null);
    // An empty setting is no decision either.
    process.env.AHIBIZZ_OPENING_AT = "";
    assert.equal(sent(proxy(request("/pretraga"))) !== null, kept.closed);
  } finally {
    if (setting === undefined) delete process.env.AHIBIZZ_OPENING_AT;
    else process.env.AHIBIZZ_OPENING_AT = setting;
  }
});
