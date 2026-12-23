import assert from "node:assert/strict";
import test from "node:test";
import { type MembershipBilling, membershipTerm } from "../src/lib/admin-billing";
import { membershipListPath, readMembershipView } from "../src/lib/admin-overview";
import {
  heldPaymentsPath,
  type PaymentPage,
  paymentListPath,
  readPaymentPage,
  readPaymentView,
} from "../src/lib/admin-payments";
import { paymentsCsv, readPayments } from "../src/server/admin/payments";
import { chargeText, heldPayment, refundedKm } from "../src/server/billing/admin";

const paramsOf = (path: string) => new URL(path, "https://ahibizz.example").searchParams;

test("a list keeps its filter, words, page and member in the address, and nothing else", () => {
  const members = { show: "istice", q: "Pekara Đe", page: 3 } as const;
  assert.deepEqual(readMembershipView(paramsOf(membershipListPath(members))), members);
  assert.equal(
    membershipListPath({ show: "svi", q: "", page: 1 }),
    "/administracija?odjeljak=clanarine",
  );
  // The link of a member card, and the button "Riješi" of a membership.
  const one = { show: "sve", q: "", page: 1, member: "user_1" } as const;
  assert.equal(paymentListPath(one), "/administracija?odjeljak=uplate&clan=user_1");
  assert.deepEqual(readPaymentView(paramsOf(paymentListPath(one))), one);
  assert.equal(
    heldPaymentsPath("user_1"),
    "/administracija?odjeljak=uplate&prikaz=provjera&clan=user_1",
  );
  // Words search through everybody; what is no filter, page or account falls away.
  assert.equal(readPaymentView(new URLSearchParams("clan=user_1&trazi=lana")).member, null);
  assert.deepEqual(
    readPaymentView(new URLSearchParams("prikaz=constructor&strana=-2&clan=../nalog")),
    { show: "sve", q: "", page: 1, member: null },
  );
});

test("a payments answer without a count, or with an unknown state, is an error", () => {
  const page: PaymentPage = {
    rows: [
      {
        id: "credits-7",
        at: "2026-12-14T10:00:00.000Z",
        member: { id: "user_1", name: "Lana" },
        what: "550 Ahi kredita",
        detail: null,
        amount: "50,00 KM",
        state: "paid",
        reason: null,
        held: null,
      },
    ],
    counts: { sve: 1, provjera: 0, clanarine: 0, krediti: 1, vraceno: 0 },
    member: null,
  };
  assert.deepEqual(readPaymentPage(page), page);
  assert.throws(() => readPaymentPage({ ...page, counts: { ...page.counts, provjera: null } }));
  assert.throws(() => readPaymentPage({ ...page, rows: [{ ...page.rows[0], state: "released" }] }));
  assert.throws(() => readPaymentPage({ counts: page.counts }));
  assert.throws(() => readPaymentPage(null));
});

test("until when a membership is paid, and what else there is to say about it", () => {
  const term = (change: Partial<MembershipBilling>) =>
    membershipTerm({
      standing: "paid",
      paidThrough: "2027-01-14T09:00:00.000Z",
      freeUntil: null,
      cancelAtPeriodEnd: false,
      paymentProblem: false,
      nextPackage: null,
      ...change,
    });
  const until = "14. 1. 2027.";
  assert.deepEqual(term({}), { until, note: null });
  assert.deepEqual(term({ nextPackage: "business" }), { until, note: "Zatim Business" });
  assert.deepEqual(term({ cancelAtPeriodEnd: true }), { until, note: "Otkazana", tone: "warn" });
  assert.deepEqual(term({ paymentProblem: true, cancelAtPeriodEnd: true }), {
    until,
    note: "Naplata nije uspjela",
    tone: "danger",
  });
  const free = { paidThrough: null, freeUntil: "2027-11-30T09:00:00.000Z" };
  assert.deepEqual(term({ ...free, standing: "free" }), { until: "30. 11. 2027.", note: null });
  assert.equal(term({ standing: "free", paidThrough: null }).note, "Još nije počela");
  assert.equal(term({ ...free, standing: "lapsed" }).note, "Besplatna godina istekla");
  assert.equal(term({ standing: "manual", paidThrough: null }).note, "Ručno dodijeljena");
  assert.deepEqual(term({ standing: "exempt", paidThrough: null }), { until: null, note: null });
});

test("an amount is said at our own price, and the order tells two equal ones apart", () => {
  const body = (data: object) => JSON.stringify({ data: { currency: "EUR", ...data } });
  const said = (data: object) => chargeText(heldPayment(body(data)));
  assert.equal(said({ total_amount: 4090 }), "Startup, 80,00 KM");
  // Basic and the pack of 550 credits both cost 25,56 €.
  assert.equal(said({ total_amount: 2556 }), "Basic, 50,00 KM");
  const metadata = { ahibizz_credit_order_id: "2b4e28ba-2fa1-41d2-883f-0016d3cca427" };
  assert.equal(said({ total_amount: 2556, metadata }), "550 kredita, 50,00 KM");
  // No price of ours: only what came, in its own currency.
  assert.equal(said({ total_amount: 3000 }), "30,00 EUR");
  assert.equal(said({ total_amount: 4090, currency: "USD" }), "40,90 USD");
  for (const nothing of ["{}", "", "nije json"]) assert.equal(chargeText(heldPayment(nothing)), "");
  // A part of a price goes back in KM to the fening, never more than was paid.
  assert.equal(refundedKm(80, 4090, 2045), 40);
  assert.equal(refundedKm(80, 4090, 1000), 19.56);
  assert.equal(refundedKm(80, 4090, 9000), 80);
});

test("with billing off the payments are empty and the database is not asked", async () => {
  const before = process.env.AHIBIZZ_BILLING;
  delete process.env.AHIBIZZ_BILLING;
  try {
    const client = {
      query: async () => assert.fail("billing is off"),
    } as unknown as Parameters<typeof readPayments>[0];
    const view = readPaymentView(new URLSearchParams("clan=user_1"));
    const page = await readPayments(client, view);
    assert.deepEqual(page.rows, []);
    assert.deepEqual(readPaymentPage(page).counts.sve, 0);
    assert.equal((await paymentsCsv(client, view)).trim().split("\r\n").length, 1);
  } finally {
    if (before !== undefined) process.env.AHIBIZZ_BILLING = before;
  }
});
