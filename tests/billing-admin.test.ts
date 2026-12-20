import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import test from "node:test";
import { billingCell } from "../src/lib/admin-billing";
import {
  chargingOfferedText,
  chooseText,
  investmentNoticeOfferedText,
  membershipChoicePath,
  membershipsNoteOfferedText,
  noPurchasesText,
  payAtBusinessOfferedText,
  payAtBusinessText,
  payingAnswerOfferedText,
  payingQuestion,
  purchasesOfferedText,
} from "../src/lib/billing-texts";
import { investmentPage } from "../src/lib/investment";
import { chargingNotice, landingMemberships, landingQuestions } from "../src/lib/landing";
import { readOwnerOverview } from "../src/server/account-overview";
import { AccountAccessError } from "../src/server/auth/accounts";
import { type AdminBillingAccount, resolveHeldEvent } from "../src/server/billing/admin";
import type { BillingConfig } from "../src/server/billing/config";
import { startFreeTerm } from "../src/server/billing/free-term";
import { type BillingAdmin, createAdminHandlers } from "../src/server/billing/http";

const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: "whsec_Zml4dHVyZQ==",
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
};
const origin = "https://ahibizz.example";
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

test("the free Basic year starts only with billing on and the app open", async () => {
  const statements: { sql: string; values: unknown[] }[] = [];
  const database = {
    async query(sql: string, values: unknown[] = []) {
      statements.push({ sql, values });
      return { rows: [] };
    },
  };
  // Billing off: nothing is written, open or closed. This is the app as it is today.
  await startFreeTerm(database, "member-1", () => false, null);
  await startFreeTerm(database, "member-1", () => true, null);
  assert.equal(statements.length, 0);
  // Billing on, the app closed: nothing either.
  await startFreeTerm(database, "member-1", () => true, config);
  assert.equal(statements.length, 0);
  await startFreeTerm(database, "member-1", () => false, config);
  assert.equal(statements.length, 1);
  assert.match(statements[0]?.sql ?? "", /INSERT INTO account_free_period/);
  assert.match(statements[0]?.sql ?? "", /'first-access'/);
  assert.match(statements[0]?.sql ?? "", /ON CONFLICT \(user_id\) DO NOTHING/);
  assert.deepEqual(statements[0]?.values, ["member-1", 12]);
  // The pre-registered person's own rule is another function, and it does not ask about billing.
  const access = read("src/server/preregistration/access.ts");
  assert.doesNotMatch(access, /billing/i);
  assert.match(access, /'preregistration'/);
});

test("with billing off the overview shows a free term only for a pre-registered person", async () => {
  const stop = new Error("the first statement is enough");
  const first = async () => {
    let sql = "";
    await assert.rejects(
      readOwnerOverview(
        {
          async query(text: string) {
            sql = text;
            throw stop;
          },
        } as never,
        "member-1",
      ),
      (error) => error === stop,
    );
    return sql;
  };
  const names = [
    "AHIBIZZ_BILLING",
    "DODO_TEST_API_KEY",
    "DODO_TEST_WEBHOOK_SECRET",
    "DODO_TEST_PRODUCT_BASIC",
    "DODO_TEST_PRODUCT_STARTUP",
    "DODO_TEST_PRODUCT_BUSINESS",
  ];
  const before = names.map((name) => process.env[name]);
  try {
    for (const name of names) delete process.env[name];
    assert.match(await first(), /f\.free_until>now\(\)\s+AND f\.source='preregistration'/);
    // Made-up values of the documented shapes: billing is on for this process only.
    Object.assign(process.env, {
      AHIBIZZ_BILLING: "test",
      DODO_TEST_API_KEY: config.apiKey,
      DODO_TEST_WEBHOOK_SECRET: config.webhookSecret,
      DODO_TEST_PRODUCT_BASIC: "pdt_basic",
      DODO_TEST_PRODUCT_STARTUP: "pdt_startup",
      DODO_TEST_PRODUCT_BUSINESS: "pdt_business",
    });
    const on = await first();
    assert.match(on, /account_free_period/);
    assert.doesNotMatch(on, /f\.source='preregistration'/);
  } finally {
    names.forEach((name, index) => {
      if (before[index] === undefined) delete process.env[name];
      else process.env[name] = before[index];
    });
  }
});

test("the column Naplata says how each membership stands", () => {
  const account = (change: Partial<AdminBillingAccount>): AdminBillingAccount => ({
    userId: "member-1",
    standing: "paid",
    paidThrough: "2026-12-27T09:00:00.000Z",
    freeUntil: null,
    cancelAtPeriodEnd: false,
    paymentProblem: false,
    nextPackage: null,
    ...change,
  });
  assert.equal(billingCell(account({})), "Plaćeno do 27. 12. 2026.");
  assert.equal(
    billingCell(account({ nextPackage: "business" })),
    "Plaćeno do 27. 12. 2026., zatim Business",
  );
  assert.equal(
    billingCell(account({ cancelAtPeriodEnd: true })),
    "Otkazano, važi do 27. 12. 2026.",
  );
  assert.equal(billingCell(account({ paymentProblem: true })), "Naplata nije uspjela");
  assert.equal(
    billingCell(
      account({ standing: "free", paidThrough: null, freeUntil: "2027-11-30T09:00:00.000Z" }),
    ),
    "Besplatno do 30. 11. 2027.",
  );
  assert.equal(
    billingCell(account({ standing: "lapsed", paidThrough: null })),
    "Besplatna godina istekla",
  );
  assert.equal(billingCell(account({ standing: "manual", paidThrough: null })), "Ručno");
  assert.equal(billingCell(account({ standing: "free", paidThrough: null })), "—");
  assert.equal(billingCell(account({ standing: "exempt" })), "—");
  assert.equal(billingCell(undefined), "—");
});

test("resolving a held event records who and what, and changes no package", async () => {
  const done: { sql: string; values: unknown[] }[] = [];
  const pool = (found: boolean) => ({
    async query(sql: string, values: unknown[]) {
      done.push({ sql, values });
      return { rows: [], rowCount: found ? 1 : 0 };
    },
  });
  await resolveHeldEvent(pool(true) as never, config, "owner-1", {
    inboxId: "42",
    note: "  Provjereno u Dodo panelu.  ",
  });
  assert.equal(done.length, 1);
  assert.deepEqual(done[0]?.values, ["42", "owner-1", "Provjereno u Dodo panelu.", "test"]);
  assert.match(done[0]?.sql ?? "", /UPDATE billing_webhook_inbox SET resolved_at=now\(\)/);
  assert.match(done[0]?.sql ?? "", /status='held' AND resolved_at IS NULL/);
  assert.doesNotMatch(done[0]?.sql ?? "", /account_package/);
  const refused = (status: number, code: string) => (error: unknown) =>
    error instanceof AccountAccessError && error.status === status && error.code === code;
  await assert.rejects(
    resolveHeldEvent(pool(false) as never, config, "owner-1", { inboxId: "42", note: "x" }),
    refused(404, "NOT_FOUND"),
  );
  for (const bad of [
    null,
    {},
    { inboxId: 42, note: "x" },
    { inboxId: "42; DROP", note: "x" },
    { inboxId: "42", note: "   " },
    { inboxId: "42", note: "x".repeat(501) },
    { inboxId: "42", note: "x", package: "business" },
  ])
    await assert.rejects(
      resolveHeldEvent(pool(true) as never, config, "owner-1", bad),
      refused(400, "INVALID_INPUT"),
    );
  assert.equal(done.length, 2);
});

test("the administration's interfaces: off is 404, the answer is uncached, a change needs our origin", async () => {
  const off = createAdminHandlers(() => "off");
  for (const response of [
    await off.read(new Request(`${origin}/api/checkout/admin`)),
    await off.resolve(new Request(`${origin}/api/checkout/admin/resolve`, { method: "POST" })),
  ])
    assert.deepEqual([response.status, await response.json()], [404, { code: "NOT_FOUND" }]);
  const got: unknown[] = [];
  const admin: BillingAdmin = {
    async read() {
      return { mode: "test", accounts: [], held: [] };
    },
    async resolve(_headers, input) {
      got.push(input);
    },
  };
  const on = createAdminHandlers(() => ({ admin, origin }));
  const shown = await on.read(new Request(`${origin}/api/checkout/admin`));
  assert.deepEqual(await shown.json(), { mode: "test", accounts: [], held: [] });
  assert.equal(shown.headers.get("cache-control"), "no-store");
  const send = (headers: Record<string, string>) =>
    on.resolve(
      new Request(`${origin}/api/checkout/admin/resolve`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ inboxId: "42", note: "Provjereno." }),
      }),
    );
  const saved = await send({});
  assert.deepEqual([saved.status, await saved.json()], [200, {}]);
  assert.deepEqual(got, [{ inboxId: "42", note: "Provjereno." }]);
  assert.equal((await send({ Origin: "https://evil.example" })).status, 403);
  assert.equal((await send({ "Content-Type": "text/plain" })).status, 415);
  // Whoever is not the administrator is refused by the account check, with its own code.
  const member = createAdminHandlers(() => ({
    admin: {
      ...admin,
      async read() {
        throw new AccountAccessError(403, "OWNER_REQUIRED");
      },
    },
    origin,
  }));
  const refused = await member.read(new Request(`${origin}/api/checkout/admin`));
  assert.deepEqual([refused.status, await refused.json()], [403, { code: "OWNER_REQUIRED" }]);
});

test("the texts billing would make false each have their replacement, word for word", () => {
  assert.equal(payAtBusinessText, "Plaćaš kod djelatnosti. U aplikaciji nema plaćanja.");
  assert.equal(
    payAtBusinessOfferedText,
    "Plaćaš kod djelatnosti. Preko AhiBizza se ova usluga ne plaća.",
  );
  assert.equal(
    investmentNoticeOfferedText,
    "Prijava nije ugovor ni obaveza ulaganja. Ovom prijavom se ne uplaćuje novac.",
  );
  assert.equal(
    investmentPage.notice,
    "Prijava nije ugovor ni obaveza ulaganja. Kroz AhiBizz se ne uplaćuje novac.",
  );
  assert.equal(noPurchasesText, "Aplikacija nema kupovina ni plaćanja.");
  assert.ok(
    purchasesOfferedText.startsWith("Članarine i Ahi kredite na webu naplaćuje Dodo Payments,"),
  );
  assert.ok(purchasesOfferedText.endsWith("U Android aplikaciji nema kupovina ni plaćanja."));
  assert.equal(chargingOfferedText, "Članarinu plaćaš karticom na webu, mjesečno, u eurima.");
  assert.equal(
    membershipsNoteOfferedText,
    "Cijene su u konvertibilnim markama (KM), mjesečno. Naplaćuje se u eurima · 1 € = 1,95583 KM. Članarina ne daje oznaku provjere ni Halal oznaku.",
  );
  assert.equal(
    payingAnswerOfferedText,
    "Na webu, karticom, na stranici Moja članarina. Plaćanje obrađuje Dodo Payments, u eurima, jednom mjesečno. Basic je besplatan prvih 12 mjeseci i ne traži karticu. Članarina se odmah vidi i u aplikaciji na telefonu, na istom nalogu.",
  );
  assert.equal(chooseText, "Izaberi {name}");
  // The question the new answer belongs to is still asked, and its old answer still stands.
  const paying = landingQuestions.find((item) => item.question === payingQuestion);
  assert.ok(paying?.answer.startsWith(chargingNotice.slice(0, -1)));
});

test("every replacement is chosen by whether billing is offered, so nothing changes while it is off", () => {
  const members = read("src/components/landing/LandingMemberships.tsx");
  // The page itself passes nothing, so the server's own answer decides.
  assert.match(members, /const offered = shown \?\? billingOffered\(\);/);
  assert.match(read("src/components/landing/LandingPage.tsx"), /<LandingMemberships \/>/);
  assert.match(members, /t\(offered \? chargingOfferedText : chargingNotice\)/);
  // The KM price counts up either way; the euro amount is added only when billing is offered.
  assert.match(members, /\{rollingPrice\(packageMonthlyPrice\(id\)\)\}/);
  assert.match(members, /offered && ` \(\$\{eurAmount\(packageMonthlyChargeEurCents\(id\)\)\}/);
  assert.match(members, /t\(offered \? membershipsNoteOfferedText : landingMemberships\.note\)/);
  assert.match(members, /t\(chooseText, \{ name \}\)/);
  // The old way in stays, for the flag-off case: registration, under the old label.
  assert.match(members, /href=\{landingPaths\.register\}/);
  assert.match(members, /t\(landingMemberships\.action\)/);
  assert.equal(landingMemberships.action, "Registruj se");
  // Basic leads to its free year, the other two to the payment page; Enterprise is untouched.
  assert.match(members, /href=\{membershipChoicePath\(id\)\}/);
  assert.deepEqual((["basic", "startup", "business"] as const).map(membershipChoicePath), [
    "/naplata/basic",
    "/naplata/placanje?paket=startup",
    "/naplata/placanje?paket=business",
  ]);
  assert.match(members, /href=\{enterpriseOffer\.contactHref\}/);
  assert.match(
    read("src/components/landing/LandingFaq.tsx"),
    /offered && item\.question === payingQuestion/,
  );
  assert.match(
    read("src/app/(otvoreno)/privatnost/page.tsx"),
    /t\(billingConfiguration\(\) \? purchasesOfferedText : noPurchasesText\)/,
  );
  assert.match(
    read("src/components/investment/InvestmentScreen.tsx"),
    /t\(billingOffered\(\) \? investmentNoticeOfferedText : investmentPage\.notice\)/,
  );
  assert.match(
    read("src/components/billing/BillingOffer.tsx"),
    /useBillingOffered\(\) \? payAtBusinessOfferedText : payAtBusinessText/,
  );
  for (const file of [
    "src/components/booking/PublicBooking.tsx",
    // Vehicles and lodging are asked for on their own screen since step 4 (2026-12-16).
    "src/components/offers/OfferRequest.tsx",
  ])
    assert.match(read(file), /<PayAtBusiness \/>/, file);
  // The frame tells the screens, from the server's own answer; outside it the answer is "no".
  assert.match(
    read("src/components/design/PublicFrame.tsx"),
    /<BillingOffer offered=\{billingOffered\(\)\}>/,
  );
});

test("no address of billing is written outside billing's own files and its listed touch points", () => {
  const files = (directory: string): string[] =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory() ? files(path) : [path];
    });
  const own = [
    "src/app/(public)/naplata/",
    "src/app/api/checkout/",
    "src/components/billing/",
    "src/server/billing/",
    // Local previews are absent from the repository and from production.
    "src/app/(public)/razvoj-pregled/",
  ];
  const touchPoints = [
    // `membershipPath`, the one name every other place uses.
    "src/lib/packages.ts",
    // `sponsoredPath` and `creditsPath` of "Sponzorisano", for the pages outside billing.
    "src/lib/sponsored.ts",
    // The examples of the three reminder mails.
    "src/server/mail/examples.ts",
  ];
  const naming = files(join(root, "src"))
    .map((file) => relative(root, file).split(sep).join("/"))
    .filter((file) => /\.(?:tsx?|css)$/.test(file))
    .filter((file) => !own.some((prefix) => file.startsWith(prefix)))
    .filter((file) => read(file).includes("/naplata"));
  assert.deepEqual(naming.sort(), touchPoints);
  // In the Play edition both prefixes answer "not available", and billing has no configuration.
  const next = read("next.config.ts");
  assert.match(next, /"\/naplata"/);
  assert.match(next, /"\/api\/checkout"/);
  assert.match(
    read(".github/workflows/ci.yml"),
    /const required = \["\/naplata", "\/api\/checkout"/,
  );
  // Only creditsMode reads the configuration past the Play flag, for credits never bought there.
  const config = read("src/server/billing/config.ts");
  assert.match(config, /play = IS_PLAY_EDITION,\n\): BillingConfig \| null \{/);
  assert.match(config, /if \(!mode \|\| play\) return null;/);
  assert.deepEqual(config.match(/billingConfiguration\([^)]*\bfalse\)/g), [
    "billingConfiguration(env, false)",
  ]);
});
