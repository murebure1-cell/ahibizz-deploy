import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { catalog } from "../src/lib/i18n/catalog";
import { type OwnWarning, ownWarningsNewestFirst } from "../src/lib/moderation";
import {
  appealSentMessage,
  supportQueueHeading,
  supportScreenTitle,
  supportTarget,
} from "../src/lib/support-requests";
import { readBusinessAllowance } from "../src/server/account-package";

const warning = (sequence: number): OwnWarning => ({
  id: `0000000${sequence}-0000-4000-8000-000000000000`,
  sequence,
  rule: "islamic_principles" as OwnWarning["rule"],
  finding: `Nalaz ${sequence}`,
  issuedAt: `2026-11-2${sequence}T10:00:00.000Z`,
  checkedOn: null,
});

test("the owner sees every warning of a business, newest first", () => {
  const items = ownWarningsNewestFirst([warning(1), warning(3), warning(2)]);
  assert.deepEqual(
    items.map((item) => item.sequence),
    [3, 2, 1],
  );
  assert.deepEqual(ownWarningsNewestFirst([]), []);
});

test("a warning's support screen is an appeal, translated", () => {
  assert.equal(supportScreenTitle("warning"), "Žalba na opomenu");
  assert.equal(supportScreenTitle("business"), "Prijavi sadržaj");
  assert.equal(supportScreenTitle("reel"), "Prijavi Reel");
  for (const text of [
    "Žalba na opomenu",
    "AhiBizz – žalba na opomenu",
    "Razlog žalbe:",
    "U poruci ostavi oznaku opomene i objasni zašto misliš da nije tačna.",
  ])
    assert.ok(Object.hasOwn(catalog, text), text);
});

test("a suspended business keeps counting toward the membership's business limit", async () => {
  let sql = "";
  const client = {
    query: async (text: string) => {
      sql = text;
      return { rows: [{ package: "basic", used: 1, founder: false }] };
    },
  } as unknown as Parameters<typeof readBusinessAllowance>[0];
  const allowance = await readBusinessAllowance(client, "account-1");
  assert.deepEqual(allowance, { package: "basic", limit: 1, used: 1 });
  assert.doesNotMatch(sql, /suspended/);
  assert.match(sql, /status<>'archived'/);
});

test("the browser title follows the checked subject, like the heading", () => {
  const title = (vrsta: string, oznaka: string) =>
    supportScreenTitle(supportTarget(vrsta, oznaka)?.subject ?? "business");
  const id = warning(1).id;
  assert.equal(title("reel", id), "Prijavi Reel");
  assert.equal(title("warning", id), "Žalba na opomenu");
  assert.equal(title("warning", "nije-oznaka"), "Prijavi sadržaj");
  assert.equal(title("business", "abc"), "Prijavi sadržaj");
});

test("an appeal has its own wording on the warning, in the form and in the admin queue", () => {
  for (const text of [
    "Uloži žalbu",
    "Ako misliš da opomena nije tačna, uloži žalbu. Odgovor stiže na email.",
    "Razlog žalbe",
    "Pošalji žalbu",
    appealSentMessage,
  ]) {
    const entry = catalog[text];
    assert.ok(entry, text);
    for (const value of Object.values(entry)) assert.ok(value.trim(), text);
  }
  assert.equal(appealSentMessage, "Žalba je zaprimljena. Odgovor stiže na email.");
  assert.equal(supportQueueHeading("warning"), "Žalba na opomenu");
  assert.equal(supportQueueHeading("review"), "Recenzija");
  assert.equal(supportQueueHeading("reel"), "Reel");

  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const owner = read("src/components/moderation/OwnerWarnings.tsx");
  assert.match(owner, /t\("Uloži žalbu"\)/);
  assert.doesNotMatch(owner, /Piši podršci|piši podršci/);
  // The warning e-mail points to the appeal too, not to a reply or a support message.
  const mail = read("src/server/mail/moderation.ts");
  assert.match(
    mail,
    /const wrongNote =\s+"Ako misliš da opomena nije tačna, u Mojim djelatnostima pritisni „Uloži žalbu“/,
  );
  assert.doesNotMatch(mail, /piši podršci/);
  const form = read("src/components/support/RequestForm.tsx");
  assert.match(form, /warning \? t\("Razlog žalbe"\)/);
  assert.match(form, /t\("Pošalji žalbu"\)/);
  assert.match(form, /warning \? t\(appealSentMessage\)/);
  const queue = read("src/app/(public)/administracija/zahtjevi/page.tsx");
  assert.match(queue, /supportQueueHeading\(item\.subject\)/);
});

test("a suspended business says so once on the owner's card", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const manager = read("src/components/directory/BusinessManager.tsx");
  assert.match(manager, /\{!suspensionInWarnings\(item\) && \(/);
  assert.equal(manager.match(/t\("Suspendovana"\)/g)?.length, 1);
  const owner = read("src/components/moderation/OwnerWarnings.tsx");
  assert.equal(owner.match(/t\("Suspendovana"\)/g)?.length, 1);
});
