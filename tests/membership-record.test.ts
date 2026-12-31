import assert from "node:assert/strict";
import test from "node:test";
import { type MembershipFacts, membershipRecord } from "../src/lib/membership-record";

const at = (day: string) => new Date(`${day}T09:00:00Z`);
const facts = (change: Partial<MembershipFacts>): MembershipFacts => ({
  package: "startup",
  founder: false,
  standing: "paid",
  cancelled: false,
  problem: false,
  nextPackage: null,
  paidThrough: null,
  freeFrom: null,
  freeUntil: null,
  payments: [],
  ...change,
});
const eight = Array.from({ length: 8 }, (_, index) => ({
  at: at(`2026-${String(index + 5).padStart(2, "0")}-14`),
  km: 80,
  package: "startup" as const,
}));
const states = (record: ReturnType<typeof membershipRecord>) =>
  record.months.map(({ state }) => state).join(" ");

test("eight months paid: what was paid for each, and the next payment", () => {
  const record = membershipRecord(
    facts({ payments: eight, paidThrough: at("2027-01-14") }),
    at("2026-12-31"),
  );
  assert.equal(record.paidKm, 640);
  assert.equal(record.until, "2027-01-14");
  assert.equal(record.daysLeft, 14);
  assert.ok(record.gone && record.gone > 0.5 && record.gone < 0.6);
  assert.equal(states(record), `${"paid ".repeat(8)}next none none none`);
  assert.deepEqual(record.months[0], {
    month: "2026-05",
    state: "paid",
    km: 80,
    day: "2026-05-14",
    package: "startup",
  });
  assert.deepEqual(record.months[8]?.day, "2027-01-14");
});

test("a payment that failed is late from the day the paid month ended", () => {
  const record = membershipRecord(
    facts({ payments: eight, paidThrough: at("2027-01-14"), problem: true }),
    at("2027-01-26"),
  );
  assert.deepEqual(record.late, { days: 12 });
  assert.equal(record.daysLeft, null);
  assert.equal(record.months.find(({ state }) => state === "late")?.month, "2027-01");
});

test("a free year: nothing is paid, and its first payment is the month after it", () => {
  const free = {
    package: "basic" as const,
    freeFrom: at("2026-12-06"),
    freeUntil: at("2027-12-06"),
  };
  const record = membershipRecord(facts({ ...free, standing: "free" }), at("2026-12-31"));
  assert.equal(record.paidKm, 0);
  assert.equal(states(record), `free ${"ahead ".repeat(11)}`.trim());
  const later = membershipRecord(facts({ ...free, standing: "free" }), at("2027-08-10"));
  assert.equal(states(later), `${"free ".repeat(8)}ahead ahead ahead next`);
  assert.equal(later.months[11]?.km, 50);
  const lapsed = membershipRecord(facts({ ...free, standing: "lapsed" }), at("2027-12-16"));
  assert.deepEqual(lapsed.late, { days: 10 });
});

test("a free year left for a paid membership: its later months are not free any more", () => {
  const record = membershipRecord(
    facts({
      payments: eight.slice(6),
      paidThrough: at("2027-01-14"),
      freeFrom: at("2026-09-06"),
      freeUntil: at("2027-09-06"),
    }),
    at("2026-12-31"),
  );
  assert.equal(states(record), `free free paid paid next ${"none ".repeat(7)}`.trim());
});

test("cancelled, given by hand and not charged: no payment is announced", () => {
  const cancelled = membershipRecord(
    facts({ payments: eight, paidThrough: at("2027-01-14"), cancelled: true }),
    at("2026-12-31"),
  );
  assert.equal(states(cancelled), `${"paid ".repeat(8)}none none none none`);
  assert.equal(cancelled.daysLeft, 14);
  const manual = membershipRecord(facts({ standing: "manual" }), at("2026-12-31"));
  assert.deepEqual([manual.until, manual.late, manual.months], [null, null, []]);
});
