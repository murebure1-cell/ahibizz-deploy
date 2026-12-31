import assert from "node:assert/strict";
import test from "node:test";
import { addMonths, aidAmount, aidInstalments, aidPlan } from "../src/lib/association-aid";

const aid = { amountMinor: 120_000, instalments: 12, firstDue: "2026-11-05" };
const paid = (...amounts: number[]) =>
  amounts.map((amountMinor, index) => ({ id: String(index), amountMinor, paidOn: "2026-11-05" }));

test("equal instalments a month apart, and the last one takes the odd feninga", () => {
  const plan = aidInstalments({ amountMinor: 100_000, instalments: 12, firstDue: "2026-10-31" });
  assert.equal(
    plan.reduce((sum, item) => sum + item.amountMinor, 0),
    100_000,
  );
  assert.deepEqual([plan[0]?.amountMinor, plan[11]?.amountMinor], [8333, 8337]);
  // A month without the day ends sooner, and the next one is on the day again.
  assert.deepEqual(
    plan.slice(0, 6).map((item) => item.due),
    ["2026-10-31", "2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"],
  );
  assert.equal(addMonths("2027-01-14", -1), "2026-12-14");
});

test("payments fill the instalments in order; one is late from the day after it was due", () => {
  const plan = aidPlan({ ...aid, payments: paid(10_000, 10_000) }, "2027-01-05");
  assert.equal(plan.paidMinor, 20_000);
  assert.equal(plan.leftMinor, 100_000);
  assert.equal(plan.late, null);
  assert.equal(plan.next?.number, 3);

  const late = aidPlan({ ...aid, payments: paid(10_000, 4_000) }, "2027-01-06");
  assert.deepEqual(late.late, { amountMinor: 16_000, since: "2026-12-05", days: 32 });
  assert.equal(late.instalments[1]?.paidMinor, 4_000);
  assert.equal(late.next?.number, 4);

  const whole = aidPlan({ ...aid, payments: paid(120_000) }, "2030-01-01");
  assert.deepEqual([whole.leftMinor, whole.late, whole.next], [0, null, null]);
});

test("an amount as it is typed", () => {
  for (const [typed, minor] of [
    ["1200", 120_000],
    ["1.200", 120_000],
    ["1.200,50 KM", 120_050],
    ["99,5", 9_950],
    ["99.50", 9_950],
    ["0", null],
    ["-5", null],
    ["1.20,00", null],
    ["", null],
  ] as const)
    assert.equal(aidAmount(typed), minor, typed);
});
