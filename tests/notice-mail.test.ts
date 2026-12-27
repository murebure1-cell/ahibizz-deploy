import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import nodemailer from "nodemailer";
import { emailContent } from "../src/server/auth/mail";
import { noticeEmailKinds, shortText } from "../src/server/mail/notice";
import {
  deliverNextNoticeMail,
  deviceKey,
  deviceLabel,
  messageNoticeDecision,
  reviewAuthorName,
} from "../src/server/notice-mail";

const origin = "https://ahibizz.example";
const common = { to: "primjer@example.invalid", mailId: "00000000-0000-4000-8000-000000000001" };
const at = "2026-12-03T09:42:00Z";

test("a waiting message mail goes once per unread streak, never after the person read it", () => {
  // Nothing read, nothing mailed before: it goes.
  assert.equal(
    messageNoticeDecision({ readSequence: 0, latestFromPeer: 1, lastMailedSequence: null }),
    "send",
  );
  // Read in the app within the delay: no mail.
  assert.equal(
    messageNoticeDecision({ readSequence: 3, latestFromPeer: 3, lastMailedSequence: null }),
    "skip",
  );
  // A mail already went for message 2 and nothing was read since: the busy chat makes no second.
  assert.equal(
    messageNoticeDecision({ readSequence: 1, latestFromPeer: 6, lastMailedSequence: 2 }),
    "skip",
  );
  // She read through that mail's message; a new unread streak starts and is told once.
  assert.equal(
    messageNoticeDecision({ readSequence: 2, latestFromPeer: 5, lastMailedSequence: 2 }),
    "send",
  );
});

test("a review author is named as the profile allows", () => {
  assert.equal(reviewAuthorName("Amra Kurtić", true), "Amra Kurtić");
  assert.equal(reviewAuthorName("Amra Kurtić", false), "Amra K.");
  assert.equal(reviewAuthorName("  Kenan   ševko Hodžić ", false), "Kenan H.");
  assert.equal(reviewAuthorName("Emir", false), "Emir");
  assert.equal(reviewAuthorName("   ", false), "Član AhiBizza");
  const address = "reviewer@example.invalid";
  assert.equal(reviewAuthorName(address, false), "Korisnik AhiBizza");
  assert.equal(reviewAuthorName(`${address} Prezime`, false), "Korisnik AhiBizza");
  assert.equal(reviewAuthorName(address, true), address);
});

test("the device is a short name and its key names no device by itself", () => {
  const edge =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0";
  assert.equal(deviceLabel(edge), "Windows · Edge");
  assert.equal(deviceLabel("AhiBizz/1.0.0 (Android)"), "Android · AhiBizz");
  assert.equal(deviceLabel(""), null);
  assert.equal(deviceLabel(undefined), null);
  const key = deviceKey("user-1", edge);
  assert.match(key, /^[a-f0-9]{64}$/);
  // The same device and browser after an update is the same device.
  assert.equal(deviceKey("user-1", edge.replaceAll("131.0", "132.0")), key);
  assert.notEqual(deviceKey("user-2", edge), key);
  assert.notEqual(deviceKey("user-1", "AhiBizz/1.0.0 (Android)"), key);
});

test("a long review is shortened at a word", () => {
  assert.equal(shortText("Kratko."), "Kratko.");
  const long = `${"riječ ".repeat(80)}kraj`;
  const short = shortText(long, 100);
  assert.ok(short.length <= 101);
  assert.ok(short.endsWith("…"));
  assert.ok(!short.includes("kraj"));
});

test("each notice renders with its link, the support address and no message text", async () => {
  const messages = [
    {
      kind: "business-submitted",
      url: `${origin}/nalog?odjeljak=djelatnosti`,
      business: "Pekara Jutro",
      at,
    },
    { kind: "business-published", url: `${origin}/djelatnosti/x`, business: "Pekara Jutro", at },
    {
      kind: "business-returned",
      url: `${origin}/nalog?odjeljak=djelatnosti`,
      business: "Pekara Jutro",
      reason: "Dodaj adresu.",
    },
    {
      kind: "business-changes-rejected",
      url: `${origin}/nalog?odjeljak=djelatnosti`,
      business: "Pekara Jutro",
      reason: "Fotografija nije s ove djelatnosti.",
    },
    {
      kind: "verification-result",
      url: `${origin}/nalog?odjeljak=profil`,
      subject: "person",
      label: "Emir P.",
      verified: true,
      reason: null,
      at,
    },
    {
      kind: "verification-result",
      url: `${origin}/nalog/verifikacija`,
      subject: "business",
      label: "Pekara Jutro",
      verified: false,
      reason: "Nije potvrđeno.",
      at,
    },
    { kind: "account-rejected", url: `${origin}/` },
    { kind: "support-received", url: `${origin}/pomoc`, topic: "Ostalo", question: "Kako?" },
    { kind: "profile-deleted", url: `${origin}/`, at },
    {
      kind: "password-changed",
      url: `${origin}/zaboravljena-lozinka`,
      at,
      device: "Android · Chrome",
    },
    { kind: "new-sign-in", url: `${origin}/nalog/prijave`, at, device: null },
    { kind: "new-message", url: `${origin}/nalog?odjeljak=poruke`, from: "Lejla H.", at },
    {
      kind: "new-review",
      url: `${origin}/djelatnosti/x`,
      business: "Pekara Jutro",
      author: "Amra K.",
      rating: 4,
      text: "Dobro.",
    },
    {
      kind: "admin-waiting",
      url: `${origin}/administracija/reels`,
      what: "reel",
      business: "Pekara Jutro",
      subject: "Zimski meni",
    },
    {
      kind: "reel-decided",
      url: `${origin}/nalog/reels?djelatnost=x`,
      published: true,
      title: "Zimski meni",
      business: "Pekara Jutro",
    },
    {
      kind: "support-answered",
      url: `${origin}/nalog/pitanja`,
      question: "Kako?",
      answer: "Ovako.",
    },
    ...(["archive", "recover", "remove"] as const).map((what) => ({
      kind: "business-by-administration" as const,
      url: `${origin}/nalog?odjeljak=djelatnosti`,
      business: "Pekara Jutro",
      what,
      at,
    })),
  ] as const;
  assert.deepEqual(
    [...new Set(messages.map((message) => message.kind))].sort(),
    [...noticeEmailKinds].sort(),
  );
  // A sink, not SMTP: nodemailer builds the message and hands it back.
  const sink = nodemailer.createTransport({ jsonTransport: true });
  for (const message of messages) {
    const content = emailContent({ ...common, ...message });
    assert.match(content.subject, /\| AhiBizz$/);
    assert.ok(content.text.includes("podrska@ahibizz.com"), message.kind);
    assert.ok(content.text.includes(origin), message.kind);
    // A message without a button names only the site; every other one carries its own link.
    if (!["account-rejected", "profile-deleted"].includes(message.kind))
      assert.ok(content.text.includes(message.url), message.kind);
    const info = await sink.sendMail({
      from: "noreply@example.invalid",
      to: common.to,
      ...content,
    });
    assert.ok(JSON.parse(String(info.message)).subject.includes("AhiBizz"));
  }
  const reset = emailContent({ ...common, ...messages[9] });
  assert.ok(reset.text.includes("Android · Chrome"));
  assert.ok(reset.text.includes("3. 12. 2026. 10:42"));
  const returned = emailContent({ ...common, ...messages[2] });
  assert.ok(returned.text.includes("Dodaj adresu."));
  const rejected = emailContent({ ...common, ...messages[3] });
  assert.equal(rejected.subject, "Izmjene za Pekara Jutro nisu prihvaćene | AhiBizz");
  assert.ok(rejected.text.includes("Fotografija nije s ove djelatnosti."));
  const removed = emailContent({ ...common, ...messages[5] });
  assert.ok(removed.text.includes("Nije potvrđeno."));
});

test("the new-message mail never carries the conversation's text", () => {
  const source = readFileSync(new URL("../src/server/notice-mail.ts", import.meta.url), "utf8");
  const compose = source.slice(
    source.indexOf('case "new-message": {'),
    source.indexOf('case "new-review": {'),
  );
  assert.ok(compose.length > 100);
  assert.ok(!/\bbody\b/.test(compose), "the message body is never read for the mail");
});

test("a sign-in takes the account row without blocking rows that refer to it", () => {
  // FOR NO KEY UPDATE still orders two sign-ins of one account; FOR UPDATE would also make every
  // insert that refers to the account (a message, a session) wait for the sign-in.
  const source = readFileSync(new URL("../src/server/notice-mail.ts", import.meta.url), "utf8");
  const record = source.slice(source.indexOf("export async function recordSignInDevice"));
  assert.ok(
    record.includes(
      '"SELECT id FROM auth_user WHERE id=$1 AND erased_at IS NULL FOR NO KEY UPDATE"',
    ),
  );
});

test("while the app is closed the queue claims only the administration's notices", async () => {
  const claims: { text: string; values: unknown[] }[] = [];
  const pool = {
    query: async (text: string, values: unknown[]) => {
      claims.push({ text, values });
      return { rows: [] };
    },
  } as unknown as Parameters<typeof deliverNextNoticeMail>[0];
  const never = async () => assert.fail("nothing is claimed, so nothing is sent");
  const setting = process.env.AHIBIZZ_OPENING_AT;
  try {
    assert.equal(await deliverNextNoticeMail(pool, origin, never, true), "idle");
    assert.equal(await deliverNextNoticeMail(pool, origin, never, false), "idle");
    // Without a word from the caller the worker follows the opening itself.
    process.env.AHIBIZZ_OPENING_AT = "closed";
    assert.equal(await deliverNextNoticeMail(pool, origin, never), "idle");
    process.env.AHIBIZZ_OPENING_AT = "off";
    assert.equal(await deliverNextNoticeMail(pool, origin, never), "idle");
  } finally {
    if (setting === undefined) delete process.env.AHIBIZZ_OPENING_AT;
    else process.env.AHIBIZZ_OPENING_AT = setting;
  }
  assert.deepEqual(
    claims.map((claim) => claim.values[1]),
    [true, false, true, false],
  );
  // The gate is entersBeforeOpening in SQL, inside the claim: a held row is never leased,
  // counted as a failure or closed. A stored address has no account and waits as well.
  const gate = (claims[0]?.text ?? "").replace(/\s+/g, " ");
  assert.ok(
    gate.includes(
      "AND (NOT $2::boolean OR m.kind IN ('password-changed','new-sign-in') OR EXISTS ( SELECT 1 FROM auth_user u WHERE u.id = m.recipient_user_id AND u.erased_at IS NULL AND u.approval = 'approved' AND u.\"emailVerified\" AND (u.role = 'owner' OR u.founder) )) ORDER BY",
    ),
  );
  assert.ok(gate.indexOf("NOT $2::boolean") < gate.indexOf("FOR UPDATE SKIP LOCKED"));
});

test("every event is wired to the queue in the transaction that makes it", () => {
  const wired: [string, string][] = [
    ["../src/server/directory/service.ts", '"business-submitted"'],
    ["../src/server/directory/service.ts", '"business-published"'],
    ["../src/server/directory/service.ts", '"business-returned"'],
    ["../src/server/directory/service.ts", '"business-changes-rejected"'],
    ["../src/server/directory/service.ts", '"business-by-administration"'],
    ["../src/server/verification.ts", '"verification-result"'],
    ["../src/server/auth/accounts.ts", '"account-rejected"'],
    ["../src/server/auth/accounts.ts", '"password-changed"'],
    ["../src/server/auth/service.ts", '"password-changed"'],
    ["../src/server/auth/service.ts", "recordSignInDevice"],
    ["../src/server/support-requests.ts", '"support-received"'],
    ["../src/server/support-requests.ts", '"support-answered"'],
    ["../src/server/account-erasure.ts", '"profile-deleted"'],
    ["../src/server/messaging/service.ts", '"new-message"'],
    ["../src/server/reviews/service.ts", "queueReviewNotice"],
    ["../src/server/reviews/guest.ts", "queueReviewNotice"],
    ["../src/server/moderation/mail-worker.ts", "deliverNextNoticeMail"],
  ];
  for (const [file, marker] of wired)
    assert.ok(
      readFileSync(new URL(file, import.meta.url), "utf8").includes(marker),
      `${file} ${marker}`,
    );
});
