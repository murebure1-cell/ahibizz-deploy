import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../src/lib/i18n/catalog";
import { type OwnWarning, ownWarningsNewestFirst } from "../src/lib/moderation";
import { supportScreenTitle, supportTarget } from "../src/lib/support-requests";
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
