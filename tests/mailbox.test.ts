import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  answerSubject,
  conversations,
  htmlWords,
  isEmail,
  type Letter,
  mailFields,
  mailViewPath,
  openFields,
  readMailView,
  splitQuoted,
} from "../src/lib/mailbox";
import { emailLogoCid } from "../src/server/mail/layout";
import {
  attachmentsOf,
  decoded,
  letterText,
  readMailboxConfiguration,
} from "../src/server/mailbox/imap";
import { composeLetter, maySent } from "../src/server/mailbox/send";

const letter = (id: string, more: Partial<Letter> = {}): Letter => ({
  id,
  own: id.startsWith("s"),
  from: { name: "Osoba", email: "osoba@primjer.example" },
  to: [{ name: "", email: "info@ahibizz.com" }],
  replyTo: "osoba@primjer.example",
  subject: "Pitanje",
  at: `2026-12-26T0${id.slice(1)}:00:00.000Z`,
  seen: true,
  mark: null,
  words: "",
  messageId: `<${id}@x>`,
  references: [],
  ...more,
});

test("letters that name one another are one conversation, and the newest decides who waits", () => {
  const answered = [
    letter("i1", { subject: "Prvi" }),
    letter("s2", {
      references: ["<i1@x>"],
      to: [{ name: "", email: "osoba@primjer.example" }],
    }),
  ];
  const [one, ...none] = conversations(answered);
  assert.equal(none.length, 0);
  assert.deepEqual(
    one && [one.id, one.subject, one.address, one.waits, one.answered, one.person.email],
    ["s2", "Prvi", "info@ahibizz.com", false, true, "osoba@primjer.example"],
  );
  const back = [...answered, letter("i3", { references: ["<s2@x>"], seen: false })];
  assert.deepEqual(
    conversations(back).map(({ waits, unread }) => [waits, unread]),
    [[true, true]],
  );
  const settled = back.map((each) => (each.own ? each : { ...each, mark: "done" as const }));
  assert.equal(conversations(settled)[0]?.waits, false);
  // It came while our answer was on its way, so it stands before it and is not read yet.
  assert.equal(
    conversations([letter("i1", { seen: false }), answered[1] as Letter])[0]?.waits,
    true,
  );
  // "Vrati u Čeka" holds although our own answer is the last one.
  assert.equal(
    conversations([letter("i1", { mark: "waits" }), answered[1] as Letter])[0]?.waits,
    true,
  );
  // A letter we began answers nobody; an answer to a letter that is gone is still an answer.
  assert.equal(conversations([letter("s1")])[0]?.answered, false);
  assert.equal(conversations([letter("s1", { references: ["<gone@x>"] })])[0]?.answered, true);
  assert.equal(conversations([letter("s1", { subject: "Re: Pitanje" })])[0]?.answered, true);
  // Two that share a letter nobody has are still one; strangers are not.
  assert.equal(
    conversations([
      letter("i1", { references: ["<gone@x>"] }),
      letter("i2", { references: ["<gone@x>"] }),
      letter("i3", { messageId: "" }),
      letter("i4", { messageId: "" }),
    ]).length,
    3,
  );
});

test("a letter's text is read from whatever it was written in, and markup becomes words", () => {
  const leaf = (encoding: string, charset = "utf-8", type = "text/plain") => ({
    type,
    encoding,
    parameters: { charset },
  });
  const raw = (text: string) => Buffer.from(text, "latin1");
  assert.equal(
    letterText(raw("=A9ta je =\r\nto?"), leaf("quoted-printable", "iso-8859-2")),
    "Šta je to?",
  );
  // Cut in the middle of a letter, as the list reads it.
  assert.equal(letterText(raw("ima=C5=A1 =C4"), leaf("quoted-printable")), "imaš");
  assert.equal(letterText(raw("U2VsYW0gxaE="), leaf("base64")), "Selam š");
  assert.equal(letterText(raw("tekst"), leaf("7bit", "nepoznat-skup")), "tekst");
  assert.equal(decoded(raw("a=b"), leaf("7bit")).toString(), "a=b");
  assert.equal(
    htmlWords(
      "<head><title>x</title></head><style>p{}</style><p>Prvi &amp; <b>drugi</b></p><script>alert(1)</script><p>Treći<br>red &lt;b&gt; &#269;</p><img src=x onerror=y",
    ),
    "Prvi & drugi\nTreći\nred <b> č",
  );
});

test("a letter made to be slow is read at once", () => {
  const plain = { type: "text/plain", encoding: "8bit" };
  const html = { type: "text/html", encoding: "8bit" };
  const started = performance.now();
  for (const piece of [
    "<!--",
    "<li ",
    "<br ",
    "<style>",
    "</style ",
    "<",
    "&#",
    "\xff",
    "\n",
    "\n> ",
    "= ",
  ])
    for (const leaf of [plain, html, { ...plain, encoding: "quoted-printable" }]) {
      const text = letterText(
        Buffer.from(`${piece.repeat(300_000 / piece.length)}a`, "latin1"),
        leaf,
      );
      splitQuoted(text);
    }
  assert.ok(performance.now() - started < 5000, `${performance.now() - started} ms`);
});

test("what an answer repeats is parted from its new words", () => {
  assert.deepEqual(
    splitQuoted(
      "Hvala!\n\nDana 25. 12. 2026. u 10:31 AhiBizz <a@b.ba> je napisao:\n> Selam\n>\n> dva\n",
    ),
    {
      text: "Hvala!",
      quoted: "Dana 25. 12. 2026. u 10:31 AhiBizz <a@b.ba> je napisao:\n> Selam\n>\n> dva",
    },
  );
  assert.deepEqual(splitQuoted("> citat\nodgovor ispod"), {
    text: "> citat\nodgovor ispod",
    quoted: "",
  });
});

test("the address keeps what is open and lets nothing else through", () => {
  const view = {
    part: "sabloni",
    mail: "i12",
    fresh: "1",
    template: "novi",
    member: "m-1",
  } as const;
  const path = mailViewPath(view);
  assert.deepEqual(readMailView(new URL(path, "https://x.invalid").searchParams), view);
  assert.deepEqual(
    readMailView(new URLSearchParams("dio=toString&mail=i0&novi=2&sablon=x&za=a/b")),
    { part: "primljeno", mail: null, fresh: null, template: null, member: null },
  );
  assert.equal(answerSubject("RE: x"), "RE: x");
  assert.equal(answerSubject("Pitanje"), "Re: Pitanje");
  for (const bad of ["a@b", "a b@c.ba", "a@b.ba, c@d.ba", "a@b.ba\nBcc: c@d.ba", "<a@b.ba>"])
    assert.equal(isEmail(bad), false, bad);
  assert.equal(isEmail("ime.prezime+x@primjer.ba"), true);
});

test("the mailbox is spoken to over TLS, and not at all without its password", () => {
  assert.equal(readMailboxConfiguration({}), null);
  const live = readMailboxConfiguration({ MAILBOX_PASSWORD: "x", MAILBOX_PORT: "143" });
  assert.deepEqual([live?.host, live?.port, live?.secure], ["mail.ahibizz.com", 993, true]);
  const local = { MAILBOX_PASSWORD: "x", MAILBOX_HOST: "127.0.0.1", MAILBOX_PORT: "3143" };
  assert.equal(readMailboxConfiguration({ ...local, NODE_ENV: "production" })?.secure, true);
  assert.equal(readMailboxConfiguration(local)?.secure, false);
});

test("an answer stays in its conversation, carries its files and never becomes markup", async () => {
  const { raw, from } = await composeLetter(
    {
      id: "d1",
      to: "osoba@primjer.example",
      subject: "Re: Pitanje",
      body: "Selam,\n\n<b>prvi</b>\ndrugi",
    },
    [{ name: "račun.pdf", type: "application/pdf", bytes: Buffer.from("pdf") }],
    {
      from: "privatnost@ahibizz.com",
      to: "osoba@primjer.example",
      messageId: "<i2@x>",
      references: ["<i1@x>"],
      ids: ["i2"],
    },
    "https://ahibizz.com",
  );
  const text = raw.toString("latin1").replace(/=\r\n/g, "");
  assert.equal(from, "privatnost@ahibizz.com");
  assert.match(text, /^From: .*<privatnost@ahibizz\.com>\r$/m);
  assert.match(text, /^In-Reply-To: <i2@x>\r$/m);
  assert.match(text, /^References: <i1@x> <i2@x>\r$/m);
  assert.match(text, /^Message-ID: <posta-d1@ahibizz\.com>\r$/m);
  assert.match(text, /&lt;b&gt;prvi&lt;\/b&gt;<br>drugi/);
  assert.doesNotMatch(text, /<h1/);
  assert.match(text, /application\/pdf/);
  assert.deepEqual(
    attachmentsOf({
      type: "multipart/mixed",
      childNodes: [
        { part: "1", type: "text/plain" },
        { part: "2", type: "image/png", id: `<${emailLogoCid}>`, size: 9 },
        {
          part: "3",
          type: "image/png",
          encoding: "base64",
          size: 100,
          parameters: { name: "a.png" },
        },
      ],
    }),
    [{ part: "3", name: "a.png", size: 73 }],
  );
  // Words after a picture, and a text sent as a part of the letter, are there to be opened.
  assert.deepEqual(
    attachmentsOf({
      type: "multipart/mixed",
      childNodes: [
        {
          type: "multipart/alternative",
          childNodes: [
            { part: "1.1", type: "text/plain" },
            { part: "1.2", type: "text/html" },
          ],
        },
        { part: "2", type: "text/plain", size: 5 },
      ],
    }),
    [{ part: "2", name: "nastavak maila.txt", size: 5 }],
  );
});

test("a subject somebody else wrote does not hold an answer back, a broken line is not a no", () => {
  const draft = { subject: "Re: {{first_name}}", body: "Selam {{dan}}", answers: "i1" };
  assert.deepEqual(openFields(draft), ["dan"]);
  assert.deepEqual(openFields({ ...draft, answers: null }), ["first_name", "dan"]);
  assert.equal(maySent({ code: "ETIMEDOUT" }), true);
  assert.equal(maySent({ code: "ECONNECTION" }), true);
  assert.equal(maySent({ code: "ESOCKET", originalCode: "ECONNREFUSED" }), false);
  assert.equal(maySent({ code: "EMESSAGE", responseCode: 554 }), false);
});

test("the prepared texts keep the house rules of what is written to members", () => {
  const sql = readFileSync("db/migrations/0141_mailbox.sql", "utf8");
  const texts = [...sql.matchAll(/^\('([^']+)', '([^']+)', '([^']+)', '([^']+)', (\d+)\)[,;]$/gm)];
  assert.equal(texts.length, 20);
  for (const [, group, name, subject = "", body = ""] of texts) {
    assert.ok(group && name);
    assert.match(body, /^Selam alejkum,\n\n/, name);
    // ti, no gender, no money, and no promised badge (src/lib/admin-messages.ts).
    assert.doesNotMatch(
      subject + body,
      /\b(paket|KM|EUR)\b|€|\b(si|sam) \p{L}+(ao|io|uo|la)\b/u,
      name,
    );
    for (const field of mailFields(body)) assert.ok(field.length <= 60);
  }
});
