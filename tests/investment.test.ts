import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { catalog } from "../src/lib/i18n/catalog";
import { investment as investmentMessages } from "../src/lib/i18n/messages/investment";
import {
  investmentAmounts,
  investmentModels,
  investmentPage,
  investmentPaths,
  investmentScreen,
  investorDetailPath,
  investorEmail,
  investorFieldErrors,
  investorListPath,
  investorStatus,
  investorStatuses,
  readInvestorApplication,
} from "../src/lib/investment";
import { communityPage, ecosystemPage } from "../src/lib/landing";
import { readInvestorNote } from "../src/server/investment/applications";

const good = {
  name: "Emir Primjerović",
  email: "Emir@Primjer.BA",
  phone: "+387 61 000 000",
  town: "Sarajevo",
  amount: "10k_to_50k",
  models: ["murabaha", "mudaraba"],
  consent: true,
};

test("the seven models carry exactly the names and the one line the owner gave", () => {
  assert.deepEqual(
    investmentModels.map((model) => [model.name, model.text]),
    [
      ["Mudaraba", "Finansiranje poduzetnika bez kapitala"],
      ["Mušaraka", "Zajedničko pokretanje biznisa"],
      ["Mušaraka mutenakisa", "Privremeno investicijsko partnerstvo"],
      ["Murabaha", "Finansiranje nabavke opreme i robe"],
      ["Idžara", "Iznajmljivanje opreme i vozila"],
      ["Kard hasen", "Beskamatna pomoć poduzetnicima"],
      ["Istisna", "Finansiranje proizvodnje i izgradnje"],
    ],
  );
  assert.deepEqual(
    investmentAmounts.map((amount) => amount.label),
    ["Do 10.000 KM", "10.000 – 50.000 KM", "Više od 50.000 KM", "Još ne znam"],
  );
  assert.deepEqual(
    investorStatuses.map((status) => status.id),
    ["new", "contacted", "accepted", "declined"],
  );
});

test("the migration allows exactly the values the code writes", () => {
  const sql = readFileSync("db/migrations/0067_investor_applications.sql", "utf8");
  for (const { id } of [...investmentModels, ...investmentAmounts, ...investorStatuses])
    assert.match(sql, new RegExp(`'${id}'`), id);
  assert.match(sql, /CREATE TABLE investor_application/);
  // No money, no document and no account stand in the table: the statements, without comments.
  const statements = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join(" ");
  assert.doesNotMatch(statements, /numeric|money|bytea|iban|user_id|account_id|amount_km/i);
});

test("a whole application is read, cleaned and kept in the models' own order", () => {
  const read = readInvestorApplication({ ...good, name: "  Emir   Primjerović " });
  assert.deepEqual(read, {
    ok: true,
    value: {
      name: "Emir Primjerović",
      email: "emir@primjer.ba",
      phone: "+387 61 000 000",
      town: "Sarajevo",
      amount: "10k_to_50k",
      models: ["mudaraba", "murabaha"],
    },
  });
  for (const amount of investmentAmounts)
    assert.equal(readInvestorApplication({ ...good, amount: amount.id }).ok, true, amount.id);
  assert.equal(
    readInvestorApplication({ ...good, models: investmentModels.map((model) => model.id) }).ok,
    true,
  );
});

test("every field is checked, with its length, and the refused ones are named", () => {
  const refused = (change: Record<string, unknown>) => {
    const read = readInvestorApplication({ ...good, ...change });
    return read.ok ? [] : read.fields;
  };
  for (const name of [
    "",
    " ",
    "A",
    "a".repeat(81),
    5,
    null,
    undefined,
    "Emir\nPrimjerović",
    `Emir${String.fromCodePoint(0x202e)}X`,
  ])
    assert.deepEqual(refused({ name }), ["name"], JSON.stringify(name));
  for (const email of [
    "",
    "emir",
    "emir@",
    "@primjer.ba",
    "emir@primjer",
    "emir primjer@primjer.ba",
    "emir@primjer..ba",
    "a@b.c",
    "emir@primjer.ba\r\nBcc: x@y.ba",
    "<emir@primjer.ba>",
    `${"a".repeat(250)}@primjer.ba`,
    ["emir@primjer.ba"],
  ])
    assert.deepEqual(refused({ email }), ["email"], JSON.stringify(email));
  for (const phone of [
    "",
    "12345",
    "+387",
    "abc def ghi",
    "061/000-000 ext",
    "1".repeat(31),
    61000000,
  ])
    assert.deepEqual(refused({ phone }), ["phone"], JSON.stringify(phone));
  for (const town of ["", "S", "s".repeat(81), 1, "Sara\tjevo"])
    assert.deepEqual(refused({ town }), ["town"], JSON.stringify(town));
  for (const amount of ["", "100000", "UP_TO_10K", 10000, null, ["undecided"]])
    assert.deepEqual(refused({ amount }), ["amount"], JSON.stringify(amount));
  for (const models of [
    [],
    "mudaraba",
    ["mudaraba", "mudaraba"],
    ["mudaraba", "lihva"],
    [1],
    null,
    [...investmentModels.map((model) => model.id), "mudaraba"],
  ])
    assert.deepEqual(refused({ models }), ["models"], JSON.stringify(models));
  for (const consent of [false, "true", 1, null, undefined, "on"])
    assert.deepEqual(refused({ consent }), ["consent"], JSON.stringify(consent));
  assert.deepEqual(refused({ name: "", models: [], consent: false }), [
    "name",
    "models",
    "consent",
  ]);
  for (const payload of [null, undefined, "prijava", 4, [good]]) {
    const read = readInvestorApplication(payload);
    assert.equal(read.ok, false);
    assert.equal(read.ok ? 0 : read.fields.length, 7);
  }
  // Every refusal has its sentence, and the sentence is translated.
  for (const text of Object.values(investorFieldErrors)) assert.ok(catalog[text], text);
});

test("what passes here passes the table's own checks: characters are counted as it counts them", () => {
  const read = (change: Record<string, unknown>) => readInvestorApplication({ ...good, ...change });
  const fields = (change: Record<string, unknown>) => {
    const result = read(change);
    return result.ok ? [] : result.fields;
  };
  // One emoji is one character for char_length, though two UTF-16 units: under the table's two.
  const emoji = String.fromCodePoint(0x1f600);
  assert.equal(emoji.length, 2);
  assert.deepEqual(fields({ name: emoji }), ["name"]);
  assert.deepEqual(fields({ town: emoji }), ["town"]);
  // Eighty of them are eighty characters, within the bound; eighty-one are not.
  assert.equal(read({ name: emoji.repeat(80) }).ok, true);
  assert.deepEqual(fields({ name: emoji.repeat(81) }), ["name"]);
  assert.equal(read({ town: "š".repeat(80) }).ok, true);
  // Half of a character is refused, so nothing is stored other than as it was read.
  assert.deepEqual(fields({ name: "Emir \ud83d" }), ["name"]);
  // An address is plain ASCII: a letter whose lower case is longer (İ becomes two) can never
  // grow past the table's 254 or differ from the database's own lower().
  const dotted = String.fromCodePoint(0x130);
  assert.deepEqual(fields({ email: `${dotted.repeat(240)}@example.com` }), ["email"]);
  for (const email of [`${dotted}mir@primjer.ba`, "emir@primjer.бг", "ćamil@primjer.ba"])
    assert.deepEqual(fields({ email }), ["email"], email);
  const longest = `${"a".repeat(64)}@${"b".repeat(185)}.com`;
  assert.equal(longest.length, 254);
  const kept = read({ email: longest.toUpperCase() });
  assert.equal(kept.ok && kept.value.email, longest);
  assert.deepEqual(fields({ email: `a${longest}` }), ["email"]);
  // The administration's search reads an address the same way.
  assert.equal(investorEmail(" Emir@Primjer.BA "), "emir@primjer.ba");
  for (const bad of ["", "emir", "emir@", "%", "emir@primjer.ba OR 1=1", null, 5])
    assert.equal(investorEmail(bad), null, JSON.stringify(bad));
});

test("the administration's note is plain bounded text, and its addresses are closed", () => {
  assert.equal(
    readInvestorNote("  Zvati poslije 16h.\r\nDrugi red. "),
    "Zvati poslije 16h.\nDrugi red.",
  );
  assert.equal(readInvestorNote(""), "");
  assert.equal(readInvestorNote("a".repeat(1000))?.length, 1000);
  for (const bad of ["a".repeat(1001), 5, null, undefined, "bilješka\u0000", "bilješka\u001b[0m"])
    assert.equal(readInvestorNote(bad), null, JSON.stringify(bad));
  assert.equal(investorStatus("contacted"), "contacted");
  for (const bad of ["", "NEW", "deleted", null, 1, ["new"]])
    assert.equal(investorStatus(bad), null);
  assert.equal(investorListPath("new"), "/administracija/investitori");
  assert.equal(investorListPath("new", 3), "/administracija/investitori?strana=3");
  assert.equal(investorListPath("declined"), "/administracija/investitori?stanje=declined");
  assert.equal(investorDetailPath("abc"), "/administracija/investitori/abc");
  assert.equal(investmentPaths.apply, "/investment#prijava");
});

test("the page says what was approved and promises nothing", () => {
  assert.equal(
    investmentPage.notice,
    "Prijava nije ugovor ni obaveza ulaganja. Kroz AhiBizz se ne uplaćuje novac.",
  );
  assert.equal(investmentPage.sent, "Prijava je poslana.");
  // The words the form shows must mean an application in every language: the bare "Prijava"
  // is the sign-in's text ("Sign in"), and the button's text is shared with the report form.
  assert.equal(investmentPage.formEyebrow, "Prijava investitora");
  assert.deepEqual(catalog[investmentPage.formEyebrow]?.en, "Investor application");
  assert.deepEqual(catalog["Pošalji prijavu"], {
    en: "Send",
    de: "Senden",
    ar: "إرسال",
    tr: "Gönder",
  });
  assert.ok(catalog[investmentPage.full]);
  assert.match(investmentPage.sentText, /emailom/);
  assert.equal(investmentPage.steps.length, 3);
  assert.match(investmentPage.steps[2]?.text ?? "", /otvaramo naknadno/);
  // Everything the feature says, in all five languages: no return, profit, guarantee or fund,
  // and never that a package, a membership or a fee gives a right to anything or pays for it.
  const bosnian = JSON.stringify([
    investmentPage,
    investmentScreen,
    investmentModels,
    investorFieldErrors,
    ecosystemPage,
    communityPage,
    Object.keys(investmentMessages),
  ]);
  assert.doesNotMatch(
    bosnian,
    /prinos|zarad|dobit|profit|garan|povrat|fond|članarin|pretplat|paket|kamata\b|dividend/i,
  );
  const translated = JSON.stringify(Object.values(investmentMessages));
  assert.doesNotMatch(
    translated,
    /\breturns?\b|profit|guarant|dividend|yield|\bfund\b|membership fee|subscription|Rendite|Gewinn|Garantie|Fonds|Mitgliedsbeitrag|kâr|getiri|garanti|aidat|ربح|أرباح|عائد|ضمان|صندوق|اشتراك/i,
  );
});
