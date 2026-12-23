import assert from "node:assert/strict";
import test from "node:test";
import { caseIcons, reminderIcon } from "../src/components/admin/case-icons";
import { phBell, phEnvelopeSimple, phPhone } from "../src/components/ph-icons";
import {
  type BusinessFacts,
  businessListPath,
  businessStanding,
  readBusinessView,
} from "../src/lib/admin-businesses";
import { logPath, readLogView } from "../src/lib/admin-log";
import { memberListPath, readMemberView } from "../src/lib/admin-members";
import { inThisMonth } from "../src/lib/display-date";
import { phoneDigits } from "../src/server/admin/members";

const query = (text: string) => new URLSearchParams(text);

test("a list opens as its address says, and its address says how it stands", () => {
  const lists = [
    [readMemberView, memberListPath, "nalozi", "svi", "suspendovani"],
    [readBusinessView, businessListPath, "djelatnosti", "sve", "bez-tacke"],
    [readLogView, logPath, "dnevnik", "odluke", "promjene"],
  ] as const;
  for (const [read, path, section, first, other] of lists) {
    const home = `/administracija?odjeljak=${section}`;
    assert.deepEqual(read(query("")), { show: first, q: "", page: 1 });
    assert.equal(path(read(query("")) as never), home);
    const asked = read(query(`prikaz=${other}&trazi=%20Amir%20&strana=3`));
    assert.deepEqual(asked, { show: other, q: "Amir", page: 3 });
    assert.equal(path(asked as never), `${home}&prikaz=${other}&trazi=Amir&strana=3`);
    // What nobody offers opens the whole list, never an error or an empty page.
    for (const wrong of ["prikaz=constructor", "prikaz=nema", "strana=0", "strana=-1", "strana=x"])
      assert.deepEqual(read(query(wrong)), { show: first, q: "", page: 1 }, wrong);
  }
});

test("the older queues open the same lists with their filter", () => {
  assert.equal(readMemberView(query("odjeljak=odobrenja")).show, "odobrenje");
  assert.equal(readBusinessView(query("odjeljak=pregled")).show, "ceka-pregled");
});

test("a business says the first thing that stands in its way", () => {
  const whole: BusinessFacts = {
    status: "published",
    suspended: false,
    changes: false,
    hasPin: true,
    hasPhoto: true,
    described: true,
  };
  const says = (facts: Partial<BusinessFacts>) => {
    const { label, act } = businessStanding({ ...whole, ...facts });
    return [label, act];
  };
  assert.deepEqual(says({}), ["Objavljena", "Otvori"]);
  assert.deepEqual(says({ described: false }), ["Kratak opis", "Dopuni"]);
  assert.deepEqual(says({ hasPhoto: false, described: false }), ["Bez fotografije", "Dopuni"]);
  assert.deepEqual(says({ hasPhoto: false, hasPin: false }), ["Bez tačke na mapi", "Dopuni"]);
  assert.deepEqual(says({ hasPin: false, changes: true }), ["Izmjene čekaju pregled", "Pregledaj"]);
  assert.deepEqual(says({ status: "pending", hasPin: false }), ["Nova, čeka pregled", "Pregledaj"]);
  assert.deepEqual(says({ status: "draft", hasPhoto: false }), ["Nacrt", "Otvori"]);
  assert.deepEqual(says({ status: "archived" }), ["Sakrivena", "Otvori"]);
  assert.deepEqual(says({ status: "draft", suspended: true }), ["Suspendovana", "Otvori"]);
});

test("one phone number is found however it is written", () => {
  for (const written of ["061 234 567", "+387 61 234 567", "00387 61/234-567", "61234567"])
    assert.equal(phoneDigits(written), "61234567", written);
  // A house number or a name is not a phone number.
  for (const other of ["12", "Amir", "Zmaja od Bosne 12", ""])
    assert.equal(phoneDigits(other), null, other);
});

test("a reminder shows what it asks for, and every kind of case has its picture", () => {
  assert.equal(reminderIcon("Nazvati oko obnove"), phPhone);
  assert.equal(reminderIcon("Pozovi u ponedjeljak"), phPhone);
  assert.equal(reminderIcon("Poslati uputstvo za sliku"), phEnvelopeSimple);
  assert.equal(reminderIcon("Provjeriti adresu"), phBell);
  for (const [kind, icon] of Object.entries(caseIcons)) assert.ok(icon, kind);
});

test("a sum names its month as it is said", () => {
  const month = (index: number) => inThisMonth(new Date(Date.UTC(2026, index, 15, 12)));
  assert.deepEqual([0, 2, 4, 7, 8, 9, 11].map(month), [
    "u januaru",
    "u martu",
    "u maju",
    "u augustu",
    "u septembru",
    "u oktobru",
    "u decembru",
  ]);
  // The month is Sarajevo's: half past eleven at night in UTC is already the next one here.
  assert.equal(inThisMonth(new Date("2026-11-30T23:30:00Z")), "u decembru");
});
