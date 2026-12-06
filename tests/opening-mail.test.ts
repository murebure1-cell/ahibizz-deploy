import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import nodemailer from "nodemailer";
import {
  approvalReviewDue,
  approvalReviewRestMinutes,
  approvalReviewSpacingMinutes,
  countOpeningGroups,
  type OpeningAccount,
  openingLinkSeconds,
  openingMailBatch,
  openingMailVariant,
} from "../src/lib/opening-mail";
import { supportEmail } from "../src/lib/support-requests";
import { AccountAccessError } from "../src/server/auth/accounts";
import {
  type ApprovalReviewEmail,
  createSmtpSender,
  emailContent,
  type OpeningEmail,
} from "../src/server/auth/mail";
import type { AuthService } from "../src/server/auth/service";
import { mailExamples } from "../src/server/mail/examples";
import { linkLifetime, listedName } from "../src/server/mail/opening";
import { createOpeningMail } from "../src/server/opening-mail/service";
import { createOpeningMailHttpHandler } from "../src/server/opening-mail-http";

const origin = "https://ahibizz.example";
// Made-up people and businesses only.
const person: OpeningAccount = {
  role: "member",
  founder: false,
  accountKind: "personal",
  erased: false,
  approval: "pending",
  emailVerified: true,
  imported: null,
  password: true,
  google: false,
};
const opening = (change: Partial<OpeningEmail> = {}): OpeningEmail => ({
  kind: "opening",
  to: "osoba1@primjer.invalid",
  variant: "sign-in",
  url: `${origin}/prijava`,
  businesses: [],
  pending: false,
  confirmsAddress: false,
  mailId: "00200000-0000-4000-8000-000000000301",
  ...change,
});
const footer = `AhiBizz podrška · ${supportEmail}\n${origin}`;
const reset = `${origin}/api/auth/reset-password/primjer?callbackURL=%2Fnova-lozinka`;
const confirmation = `${origin}/api/auth/verify-email?token=primjer&callbackURL=%2Fprijava%3Fpotvrdeno%3D1`;

test("who gets the opening e-mail, and in which form", () => {
  const cases: [Partial<OpeningAccount>, ReturnType<typeof openingMailVariant>][] = [
    [{}, "sign-in"],
    [{ password: false, google: true }, "sign-in"],
    [{ password: false }, "set-password"],
    // An account the import made: no password, the address from the file.
    [
      { emailVerified: false, password: false, imported: { created: true, notify: true } },
      "set-password",
    ],
    // It already set its password and the address is confirmed: an ordinary sign-in.
    [{ imported: { created: true, notify: true } }, "sign-in"],
    // The file held its e-mail back: a doubtful address is not written to.
    [{ emailVerified: false, password: false, imported: { created: true, notify: false } }, null],
    [{ password: false, imported: { created: true, notify: false } }, null],
    [{ password: false, imported: { created: true, notify: true } }, "set-password"],
    [{ imported: { created: true, notify: false } }, "sign-in"],
    [{ password: false, google: true, imported: { created: true, notify: false } }, "sign-in"],
    // Somebody registered and never confirmed: the confirmation link, nothing more.
    [{ emailVerified: false }, "confirm"],
    [{ emailVerified: false, imported: { created: false, notify: true } }, "confirm"],
    // Unconfirmed with no password and not from the import: nobody typed that address.
    [{ emailVerified: false, password: false, google: true }, null],
    [{ approval: "approved" }, "sign-in"],
    [{ approval: "suspended" }, null],
    [{ erased: true }, null],
    // The administration is never written to.
    [{ role: "owner" }, null],
    [{ founder: true }, null],
    [{ accountKind: "administration" }, null],
  ];
  for (const [change, expected] of cases)
    assert.equal(openingMailVariant({ ...person, ...change }), expected, JSON.stringify(change));
});

test("the groups on the page count each form, and those awaiting approval across them", () => {
  assert.deepEqual(
    countOpeningGroups([
      { variant: "sign-in", approval: "approved" },
      { variant: "sign-in", approval: "pending" },
      { variant: "set-password", approval: "pending" },
      { variant: "set-password", approval: "pending" },
      { variant: "confirm", approval: "pending" },
    ]),
    { signIn: 2, setPassword: 2, confirm: 1, pending: 4 },
  );
  assert.equal(openingMailBatch, 10);
});

test("an account with a password is told to sign in", () => {
  const mail = emailContent(opening({ pending: false }));
  assert.equal(mail.subject, "AhiBizz je otvoren — AhiBizz");
  assert.equal(
    mail.text,
    [
      "Aplikacija AhiBizz je sada otvorena.",
      "Možeš se prijaviti svojim podacima.",
      `${origin}/prijava`,
      footer,
    ].join("\n\n"),
  );
  assert.match(mail.html, /<a class="cta"[^>]*>Prijavi se<\/a>/);
  // While it waits for approval it is told so, and when signing in will work; no button
  // offers a sign-in the app would refuse.
  const waiting = emailContent(opening({ pending: true }));
  assert.equal(
    waiting.text,
    [
      "Aplikacija AhiBizz je sada otvorena.",
      "Administracija ručno odobrava nove naloge. Kad tvoj bude odobren, dobit ćeš email.",
      "Tada se možeš prijaviti svojim podacima.",
      footer,
    ].join("\n\n"),
  );
  assert.doesNotMatch(waiting.html, /class="cta"/);
  assert.doesNotMatch(waiting.html, /Prijavi se/);
});

test("an imported account without a password gets its own link to set one", () => {
  const mail = emailContent(
    opening({
      variant: "set-password",
      url: reset,
      businesses: ["Stolarija Primjer", "Pekara Jutro"],
      pending: true,
      confirmsAddress: true,
    }),
  );
  assert.equal(
    mail.text,
    [
      "Aplikacija AhiBizz je sada otvorena.",
      "Pripremili smo ti nalog na ovu email adresu i djelatnosti „Stolarija Primjer“ i „Pekara Jutro“.",
      "Tvoj lični profil i djelatnost su javni. Kad uđeš, dodaj svoju fotografiju i dopuni što nedostaje; aplikacija ti pokaže šta.",
      "Postavi lozinku sada; prijava radi kad nalog bude odobren.",
      "Postavljanjem lozinke potvrđuješ i email adresu.",
      "Administracija ručno odobrava nove naloge. Kad tvoj bude odobren, dobit ćeš email.",
      reset,
      "Link vrijedi 1 sat. Ako istekne, koristi Zaboravljena lozinka na stranici za prijavu.",
      footer,
    ].join("\n\n"),
  );
  assert.match(
    mail.html,
    /<a class="cta" href="https:\/\/ahibizz\.example\/api\/auth\/reset-password\/primjer\?callbackURL=%2Fnova-lozinka"[^>]*>Postavi lozinku<\/a>/,
  );
  // A confirmed, approved account without a password is not told that the password confirms
  // anything, nor that it waits.
  const confirmed = emailContent(opening({ variant: "set-password", url: reset }));
  assert.ok(!confirmed.text.includes("potvrđuješ"));
  assert.ok(confirmed.text.includes("Za ulazak prvo postavi lozinku."));
  assert.ok(!confirmed.text.includes("Administracija ručno"));
});

test("an unconfirmed address learns no more than a registration confirmation says", () => {
  const mail = emailContent(
    opening({
      variant: "confirm",
      url: confirmation,
      // Even if a caller passed them, no business is named to an unproven address.
      businesses: ["Studio Primjer"],
      pending: true,
    }),
  );
  assert.equal(
    mail.text,
    [
      "Aplikacija AhiBizz je sada otvorena.",
      "Za ulazak prvo potvrdi email adresu.",
      confirmation,
      "Link vrijedi 1 sat. Ako istekne, na stranici za prijavu odaberi Pošalji novu potvrdu emaila. Ako nalog nije tvoj, zanemari ovu poruku.",
      footer,
    ].join("\n\n"),
  );
  assert.match(mail.html, />Potvrdi email<\/a>/);
  // Nor whether the account was approved: the text is the same either way.
  assert.equal(
    emailContent(opening({ variant: "confirm", url: confirmation, pending: false })).text,
    mail.text,
  );
});

test("no form promises a date, a price, a package, a badge or an investment", () => {
  for (const variant of ["sign-in", "set-password", "confirm"] as const)
    for (const pending of [true, false]) {
      const { text, subject } = emailContent(
        opening({ variant, pending, url: variant === "sign-in" ? `${origin}/prijava` : reset }),
      );
      assert.match(subject, /AhiBizz$/);
      assert.doesNotMatch(
        text,
        /BAM|KM\b|cijen|paket|članarin|Basic|Startup|besplat|verifik|Halal|investic|Investment|\d{1,2}\. ?\d{1,2}\. ?20\d\d|sutra|danas/i,
      );
    }
});

test("the link lifetime is the sign-in library's own and is said in hours", () => {
  assert.equal(openingLinkSeconds, 3600);
  const config = readFileSync("src/server/auth/service.ts", "utf8");
  assert.match(config, /resetPasswordTokenExpiresIn: 3600,/);
  assert.match(config, /emailVerification: \{[^}]*expiresIn: 3600,/s);
  assert.equal(linkLifetime(3600), "Link vrijedi 1 sat.");
  assert.equal(linkLifetime(7200), "Link vrijedi 2 sata.");
  assert.equal(linkLifetime(5 * 3600), "Link vrijedi 5 sati.");
});

const review = (change: Partial<ApprovalReviewEmail> = {}): ApprovalReviewEmail => ({
  kind: "approval-review",
  to: "administracija@primjer.invalid",
  url: `${origin}/administracija?odjeljak=odobrenja`,
  names: ["Emir Primjerović", "Lejla\r\nHodžić"],
  total: 5,
  mailId: "00200000-0000-4000-8000-000000000302",
  ...change,
});

test("the administration's note names the accounts and nothing else of them", () => {
  const mail = emailContent(review());
  assert.equal(mail.subject, "Nalozi čekaju odobrenje — AhiBizz");
  assert.equal(
    mail.text,
    [
      "Ovi nalozi su potvrdili email i čekaju odluku:",
      "Emir Primjerović · Lejla Hodžić",
      "Ukupno čeka odobrenje: 5.",
      `${origin}/administracija?odjeljak=odobrenja`,
      "Šaljemo najviše jedan ovakav email u 10 minuta. Novi nalozi dolaze u sljedećem.",
      footer,
    ].join("\n\n"),
  );
  assert.match(mail.html, />Pregledaj naloge<\/a>/);
  // No address of anybody in it: the only one is the support line of every message.
  assert.deepEqual(
    [...`${mail.text}${mail.html}`.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((match) => match[0]),
    [...`${mail.text}${mail.html}`.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)]
      .map((match) => match[0])
      .filter((address) => address === supportEmail || address === "ahibizz-wordmark@ahibizz.com"),
  );
  assert.ok(!mail.text.includes("administracija@primjer.invalid"));
  // A name is shown as typed, but a word that looks like an address or a link is left out.
  assert.equal(listedName("ana@primjer.invalid"), "…");
  assert.equal(listedName("Ana Primjer ana@primjer.invalid"), "Ana Primjer …");
  assert.equal(listedName("Posjeti https://primjer.invalid/x"), "Posjeti …");
  assert.equal(listedName("WWW.primjer.invalid Emir"), "… Emir");
  assert.equal(listedName("Emir Primjerović"), "Emir Primjerović");
  assert.equal(listedName(" \u0007 "), "—");
  const masked = emailContent(review({ names: ["lejla@primjer.invalid", "www.primjer.invalid"] }));
  assert.ok(!`${masked.text}${masked.html}`.includes("primjer.invalid"));
});

test("one administration account gets at most one note in ten minutes", () => {
  const minute = 60_000;
  const now = 1_800_000_000_000;
  assert.equal(approvalReviewSpacingMinutes, 10);
  assert.equal(approvalReviewDue(null, now), true);
  const sent = (ago: number) => ({ lastSentAt: now - ago * minute, attemptAt: null, failures: 0 });
  assert.equal(approvalReviewDue(sent(9.9), now), false);
  assert.equal(approvalReviewDue(sent(10), now), true);
  // A claim or a failed attempt holds at least ten minutes, longer with each failure, never
  // more than an hour.
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 20].map(approvalReviewRestMinutes),
    [10, 10, 10, 10, 16, 32, 60, 60],
  );
  const failed = (ago: number, failures: number) => ({
    lastSentAt: null,
    attemptAt: now - ago * minute,
    failures,
  });
  assert.equal(approvalReviewDue(failed(9.9, 2), now), false);
  assert.equal(approvalReviewDue(failed(10, 2), now), true);
  assert.equal(approvalReviewDue(failed(15, 4), now), false);
  assert.equal(approvalReviewDue(failed(16, 4), now), true);
  // A claim whose message went out but was never recorded (the process stopped in between)
  // keeps the next message off for the whole ten minutes, not one.
  assert.equal(approvalReviewDue(failed(2, 0), now), false);
  assert.equal(approvalReviewDue(failed(9.9, 0), now), false);
  assert.equal(approvalReviewDue(failed(10, 0), now), true);
  // The database holds the claim exactly as long.
  const worker = readFileSync("src/server/auth/approval-review.ts", "utf8");
  assert.match(worker, /GREATEST\(\$2, LEAST\(60, power\(2, LEAST\(6, m\.failures\)\)\)::int\)/);
});

test("both messages stand among the e-mail examples, as active ones", () => {
  for (const id of [
    "opening-sign-in",
    "opening-sign-in-pending",
    "opening-set-password",
    "opening-set-password-approved",
    "opening-confirm",
    "approval-review",
  ]) {
    const example = mailExamples.find((entry) => entry.id === id);
    assert.ok(example, id);
    assert.equal(example.active, true);
    assert.match(example.render(origin).subject, /AhiBizz$/);
  }
  // Every sentence the opening mail can send is visible to the owner in one of them.
  const shown = mailExamples
    .filter((entry) => entry.id.startsWith("opening-"))
    .map((entry) => entry.render(origin).text)
    .join("\n");
  for (const sentence of [
    "Možeš se prijaviti svojim podacima.",
    "Tada se možeš prijaviti svojim podacima.",
    "Za ulazak prvo postavi lozinku.",
    "Postavi lozinku sada; prijava radi kad nalog bude odobren.",
    "Postavljanjem lozinke potvrđuješ i email adresu.",
    "Za ulazak prvo potvrdi email adresu.",
    "Administracija ručno odobrava nove naloge. Kad tvoj bude odobren, dobit ćeš email.",
    "Pripremili smo ti nalog na ovu email adresu i djelatnost „Studio Primjer“.",
    "Tvoj lični profil i djelatnost su javni. Kad uđeš, dodaj svoju fotografiju i dopuni što nedostaje; aplikacija ti pokaže šta.",
    "Ako nalog nije tvoj, zanemari ovu poruku.",
  ])
    assert.ok(shown.includes(sentence), sentence);
});

test("the ordinary sender gives each message its own identity", async (t) => {
  const local = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const raw: string[] = [];
  t.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (mail: Parameters<typeof local.sendMail>[0]) => {
      raw.push((await local.sendMail(mail)).message.toString("utf8").replace(/\r?\n[ \t]+/g, " "));
    },
  }));
  const send = createSmtpSender({
    host: "unused.invalid",
    port: 465,
    secure: true,
    user: "fixture",
    password: "fixture",
    from: "no-reply@example.invalid",
  });
  await send(opening());
  await send(review());
  assert.ok(raw[0]?.includes(`Message-ID: <opening-${opening().mailId}@example.invalid>`));
  assert.ok(raw[1]?.includes(`Message-ID: <approval-review-${review().mailId}@example.invalid>`));
});

/** A stand-in for the sign-in library and the database, with one administrator signed in. */
function closedService(role: "owner" | "member") {
  const asked: string[] = [];
  const sent: unknown[] = [];
  const auth = {
    api: {
      getSession: async () => ({
        session: { id: "session-1", userId: "admin-1", token: "token-1" },
        user: { id: "admin-1" },
      }),
    },
  } as unknown as AuthService;
  const client = {
    async query(text: string) {
      asked.push(text);
      if (/FROM auth_user WHERE id = \$1/.test(text))
        return {
          rows: [
            {
              id: "admin-1",
              name: "AhiBizz administracija",
              email: "administracija@primjer.invalid",
              emailVerified: true,
              role,
              approval: "approved",
            },
          ],
          rowCount: 1,
        };
      if (/locked_session/.test(text)) return { rows: [{ id: "session-1" }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  const pool = {
    connect: async () => client,
    async query(text: string) {
      asked.push(text);
      return { rows: [], rowCount: 0 };
    },
  };
  const service = createOpeningMail(auth, pool as never, {
    baseURL: origin,
    closed: () => true,
    send: async (message) => {
      sent.push(message);
    },
  });
  const headers = new Headers({ "X-AhiBizz-Account-ID": "admin-1" });
  return { service, asked, sent, headers };
}

test("while the app is closed the action refuses and touches nobody", async () => {
  const { service, asked, sent, headers } = closedService("owner");
  await assert.rejects(
    service.send(headers, 3),
    (error) =>
      error instanceof AccountAccessError && error.status === 409 && error.code === "APP_CLOSED",
  );
  assert.deepEqual(sent, []);
  assert.ok(!asked.some((text) => /opening_mail|auth_verification|auth_attempt_limit/.test(text)));
  // The page still shows the numbers, and that the app is closed.
  const status = await service.status(headers);
  assert.equal(status.closed, true);
  // A member is refused before the opening is even asked about.
  const member = closedService("member");
  await assert.rejects(
    member.service.send(member.headers, 3),
    (error) => error instanceof AccountAccessError && error.code === "OWNER_REQUIRED",
  );
  // A wrong number is refused before anything is read.
  await assert.rejects(
    service.send(headers, 0),
    (error) => error instanceof AccountAccessError && error.code === "INVALID_REQUEST",
  );
});

const adminId = "admin-fixture";
function handlerFixture(deny?: { status: number; code: string }) {
  const calls: string[] = [];
  const who = (headers: Headers) => {
    if (deny) throw new AccountAccessError(deny.status, deny.code);
    if (headers.get("X-AhiBizz-Account-ID") !== adminId)
      throw new AccountAccessError(401, "ACCOUNT_IDENTITY_CHANGED");
  };
  const status = {
    closed: false,
    waiting: 3,
    groups: { signIn: 1, setPassword: 1, confirm: 1, pending: 2 },
    sent: 0,
  };
  const handler = createOpeningMailHttpHandler(
    {
      async operator(headers) {
        calls.push("operator");
        who(headers);
        return { id: adminId };
      },
      async status(headers) {
        who(headers);
        calls.push("status");
        return status;
      },
      async send(headers, expected) {
        who(headers);
        calls.push(`send:${String(expected)}`);
        return { ...status, waiting: 0, sent: 3, delivered: 3, sentTo: [], failed: [], ready: 0 };
      },
    },
    origin,
  );
  const request = (
    init: {
      method?: string;
      path?: string;
      origin?: string | null;
      type?: string | null;
      account?: string | null;
      body?: string;
    } = {},
  ) => {
    const headers = new Headers();
    if (init.origin !== null) headers.set("origin", init.origin ?? origin);
    if (init.type !== null) headers.set("content-type", init.type ?? "application/json");
    if (init.account !== null) headers.set("X-AhiBizz-Account-ID", init.account ?? adminId);
    const method = init.method ?? "POST";
    return handler(
      new Request(new URL(init.path ?? "/api/admin/opening-mail", origin), {
        method,
        headers,
        body: method === "GET" ? undefined : (init.body ?? '{"confirm":true,"expected":3}'),
      }),
    );
  };
  return { calls, request };
}
const answer = async (response: Response) => ({
  status: response.status,
  body: (await response.json()) as Record<string, unknown>,
  cache: response.headers.get("cache-control"),
});

test("the action is the administrator's, from this site, as JSON", async () => {
  const f = handlerFixture();
  const shown = await answer(await f.request({ method: "GET" }));
  assert.equal(shown.status, 200);
  assert.equal(shown.cache, "no-store");
  const sent = await answer(await f.request());
  assert.equal(sent.status, 200);
  assert.equal(sent.body.delivered, 3);
  assert.deepEqual(f.calls, ["status", "operator", "send:3"]);

  for (const other of ["https://other.example", `${origin}.evil.example`, null])
    assert.deepEqual(await answer(await f.request({ origin: other })), {
      status: 403,
      body: { code: "INVALID_ORIGIN" },
      cache: "no-store",
    });
  assert.equal((await f.request({ type: "text/plain" })).status, 415);
  for (const body of ['{"expected":3}', '{"confirm":"yes","expected":3}', '{"confirm":true,"x":1}'])
    assert.deepEqual((await answer(await f.request({ body }))).body, { code: "INVALID_REQUEST" });
  assert.equal((await f.request({ method: "PUT" })).status, 405);
  assert.equal((await f.request({ path: "/api/admin/opening-mail?x=1" })).status, 404);
  assert.equal((await f.request({ path: "/api/admin/opening-mail/x" })).status, 404);
  // Somebody else's page, or nobody's.
  assert.equal((await f.request({ account: null })).status, 401);
  for (const deny of [
    { status: 403, code: "OWNER_REQUIRED" },
    { status: 401, code: "AUTHENTICATION_REQUIRED" },
  ]) {
    const refused = handlerFixture(deny);
    assert.deepEqual((await answer(await refused.request())).body, { code: deny.code });
    assert.deepEqual((await answer(await refused.request({ method: "GET" }))).body, {
      code: deny.code,
    });
    assert.deepEqual(refused.calls, ["operator"]);
  }
});

test("the migration notes only what was sent to whom", () => {
  const sql = readFileSync("db/migrations/0069_opening_mail.sql", "utf8");
  const statements = sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
  for (const table of ["opening_mail", "approval_review_mail", "approval_review_notice"])
    assert.match(statements, new RegExp(`CREATE TABLE ${table} `));
  assert.doesNotMatch(statements, /\bname\b|\bemail\b|phone|token|password/i);
  assert.doesNotMatch(statements, /ALTER TABLE|DROP |UPDATE |DELETE FROM/i);
});
