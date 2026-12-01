import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import { supportEmail } from "../src/lib/support-requests";
import { createSmtpSender, emailContent, type PreregistrationEmail } from "../src/server/auth/mail";
import { mailExamples } from "../src/server/mail/examples";
import { emailLogoCid, renderAhiEmail } from "../src/server/mail/layout";
import { emailPreviewDocument } from "../src/server/mail/preview";
import {
  awaitsFirstPassword,
  confirmPreregisteredEmail,
} from "../src/server/preregistration/confirm";
import { retried } from "../src/server/preregistration/retry";

const origin = "https://ahibizz.example";
// A made-up person and business.
const message: PreregistrationEmail = {
  kind: "preregistration",
  to: "osoba1@primjer.invalid",
  url: `${origin}/`,
  businesses: ["Stolarija Primjer"],
  noticeId: "00200000-0000-4000-8000-000000000201",
};

test("the message says what is recorded and asks nothing of the person", () => {
  const mail = emailContent(message);
  assert.equal(mail.subject, "Tvoja pretprijava je zabilježena — AhiBizz");
  assert.equal(
    mail.text,
    [
      "Pripremili smo ti nalog na ovu email adresu i djelatnost „Stolarija Primjer“.",
      "Aplikacija još nije otvorena. Javit ćemo ti se emailom kada se otvori.",
      "Do tada ne trebaš ništa raditi.",
      `Ako želiš da obrišemo tvoje podatke, piši na ${supportEmail}.`,
      `AhiBizz podrška · ${supportEmail}\n${origin}`,
    ].join("\n\n"),
  );
});

test("the subject, the heading and the first line each say something of their own", () => {
  const mail = emailContent(message);
  assert.equal((mail.text.match(/zabilježena/g) ?? []).length, 0);
  assert.equal((mail.html.match(/zabilježena/g) ?? []).length, 2);
  assert.ok(mail.text.startsWith("Pripremili smo ti nalog na ovu email adresu"));
});

test("several businesses are all named, and none still leaves a whole sentence", () => {
  const two = emailContent({
    ...message,
    businesses: ["Autoservis Primjer", "Vulkanizer Primjer"],
  });
  assert.ok(
    two.text.includes(
      "Pripremili smo ti nalog na ovu email adresu i djelatnosti „Autoservis Primjer“ i „Vulkanizer Primjer“.",
    ),
  );
  const three = emailContent({ ...message, businesses: ["A", "B", "C"] });
  assert.ok(three.text.includes("djelatnosti „A“, „B“ i „C“."));
  const none = emailContent({ ...message, businesses: [] });
  assert.ok(none.text.includes("Pripremili smo ti nalog na ovu email adresu."));
  assert.doesNotMatch(none.text, /djelatnost/);
});

test("nothing in it leads into the closed app or promises anything", () => {
  const mail = emailContent(message);
  // No button and no link in the body: the only links are the support address and the site's
  // own front address in the footer, which is the presentation and stays open.
  const links = [...mail.html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(links, [`mailto:${supportEmail}`, `${origin}/`]);
  assert.doesNotMatch(mail.html, /class="cta" href/);
  for (const text of [mail.text, mail.html]) {
    assert.doesNotMatch(text, /\/prijava|\/registracija|\/nalog|\/api\/|token|lozink/i);
    // No day of opening, no membership (package) or price, no verification, no investment.
    assert.doesNotMatch(text, /\b20\d\d\b|decembr|januar|sedmic|uskoro/i);
    assert.doesNotMatch(text, /paket|članarin|basic|startup|business|KM\b|BAM|besplatn|cijen/i);
    assert.doesNotMatch(text, /verifik|halal|invest|ulaganj|dobit/i);
    assert.ok(!text.includes(message.to));
  }
});

test("it stands in the app's layout, and a business name is plain text", () => {
  const mail = emailContent({ ...message, businesses: ['Studio <b>"Nova"</b> & Co.'] });
  assert.ok(mail.html.includes(`src="cid:${emailLogoCid}"`));
  assert.ok(mail.html.includes('<html lang="bs">'));
  assert.ok(mail.html.includes(`href="mailto:${supportEmail}"`));
  assert.ok(mail.html.includes("Studio &lt;b&gt;&quot;Nova&quot;&lt;/b&gt; &amp; Co."));
  assert.ok(!mail.html.includes("<b>"));
  assert.match(mail.html, /<h1[^>]*>Pretprijava je zabilježena<\/h1>/);
  // The other messages keep their button and their link.
  const other = renderAhiEmail({
    subject: "Primjer — AhiBizz",
    title: "Primjer",
    intro: "Uvod",
    actionLabel: "Otvori",
    url: `${origin}/prijava`,
  });
  assert.ok(other.html.includes(`class="cta" href="${origin}/prijava"`));
  assert.ok(other.text.includes(`${origin}/prijava`));
});

test("the administration sees the same message among the e-mail examples", () => {
  const example = mailExamples.find((entry) => entry.id === "preregistration");
  assert.ok(example);
  assert.equal(example.group, "Pretprijave");
  assert.equal(example.active, true);
  const shown = example.render(origin);
  assert.equal(shown.subject, emailContent(message).subject);
  assert.ok(shown.text.includes("„Studio Primjer“"));
  assert.ok(emailPreviewDocument(shown.html, origin).includes("Pretprijava je zabilježena"));
});

test("the ordinary sender delivers it once per person under one identity", async (t) => {
  const local = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: "windows",
  });
  let raw = "";
  t.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (mail: Parameters<typeof local.sendMail>[0]) => {
      raw = (await local.sendMail(mail)).message.toString("utf8");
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
  await send(message);
  assert.match(raw, /From: AhiBizz <no-reply@example\.invalid>/i);
  assert.match(raw, /To: osoba1@primjer\.invalid/i);
  assert.match(raw, /Reply-To:[^\r\n]*<podrska@ahibizz\.com>/i);
  // A long header may be folded onto the next line.
  assert.ok(
    raw
      .replace(/\r\n[ \t]+/g, " ")
      .includes(`Message-ID: <preregistration-${message.noticeId}@example.invalid>`),
  );
  assert.match(raw, /Content-Type: text\/plain/i);
  assert.match(raw, /Content-Type: text\/html/i);
  assert.ok(raw.includes(`Content-ID: <${emailLogoCid}>`));
});

test("a failed delivery is logged by kind only, never with the address", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  t.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async () => {
      throw Object.assign(new Error(`550 ${message.to}`), { code: "EENVELOPE", responseCode: 550 });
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
  await assert.rejects(send(message));
  assert.equal(log.mock.callCount(), 1);
  const logged = JSON.stringify(log.mock.calls[0]?.arguments);
  assert.ok(logged.includes('"kind":"preregistration"'));
  assert.ok(!logged.includes("primjer.invalid"));
});

test("setting a password by the recovery link confirms only an address the import brought", async () => {
  const asked: { text: string; values: unknown[] | undefined }[] = [];
  await confirmPreregisteredEmail(
    {
      async query(text, values) {
        asked.push({ text, values });
      },
    },
    "user-fixture",
  );
  assert.equal(asked.length, 1);
  const [{ text, values }] = asked as [{ text: string; values: unknown[] }];
  assert.deepEqual(values, ["user-fixture"]);
  assert.match(text, /UPDATE auth_user SET "emailVerified"=true/);
  // Only an account the import itself made, never an erased one, and never the approval.
  assert.match(text, /preregistration_account a\s+WHERE a\.user_id=\$1 AND a\.account_created/);
  assert.match(text, /erased_at IS NULL/);
  assert.doesNotMatch(text, /approval|role/);
});

test("registering again sends the recovery link only to an imported account with no password", async () => {
  const asked: { text: string; values: unknown[] | undefined }[] = [];
  const database = (rows: unknown[]) => ({
    async query(text: string, values?: unknown[]) {
      asked.push({ text, values });
      return { rows };
    },
  });
  assert.equal(await awaitsFirstPassword(database([{}]), "user-fixture"), true);
  assert.equal(await awaitsFirstPassword(database([]), "user-fixture"), false);
  const [{ text, values }] = asked as [{ text: string; values: unknown[] }];
  assert.deepEqual(values, ["user-fixture"]);
  assert.doesNotMatch(text, /UPDATE|INSERT|DELETE/);
  // An account the import made, not erased or suspended, with no password of its own.
  assert.match(text, /preregistration_account a\s+WHERE a\.user_id=u\.id AND a\.account_created/);
  assert.match(text, /erased_at IS NULL AND u\.approval<>'suspended'/);
  assert.match(text, /NOT EXISTS \(SELECT 1 FROM auth_account c/);
  assert.match(text, /"providerId"='credential'\s+AND c\.password IS NOT NULL/);
});

test("the note that a message went out is written again after a passing fault", async () => {
  let calls = 0;
  const written = await retried(
    async () => {
      calls++;
      if (calls < 3) throw new Error("fixture fault");
      return "written";
    },
    3,
    1,
  );
  assert.deepEqual([written, calls], ["written", 3]);
  calls = 0;
  await assert.rejects(
    retried(
      async () => {
        calls++;
        throw new Error(`fixture fault ${calls}`);
      },
      3,
      1,
    ),
    /fixture fault 3/,
  );
  assert.equal(calls, 3);
});
