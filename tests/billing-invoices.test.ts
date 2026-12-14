import assert from "node:assert/strict";
import test from "node:test";
import { AccountAccessError } from "../src/server/auth/accounts";
import type { BillingConfig } from "../src/server/billing/config";
import { createDodoClient, DodoError } from "../src/server/billing/dodo";
import { type BillingMembers, createMemberHandlers } from "../src/server/billing/http";
import { listInvoices, readInvoice } from "../src/server/billing/invoices";
import { billingMailContent, billingMailCopy } from "../src/server/mail/billing";

const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: "whsec_Zml4dHVyZQ==",
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
};
const origin = "https://ahibizz.example";
const paymentId = "5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11";

test("the list is the member's own succeeded, charged payments of this mode, newest first", async () => {
  const asked: { sql: string; values: unknown[] }[] = [];
  const pool = {
    async query(sql: string, values: unknown[]) {
      asked.push({ sql, values });
      return {
        rows: [
          {
            id: paymentId,
            paid_at: new Date("2026-11-27T09:00:00Z"),
            package: "startup",
            gross_minor: 2551,
          },
        ],
      };
    },
  };
  assert.deepEqual(await listInvoices(pool as never, "member-1", config), [
    {
      id: paymentId,
      paidAt: "2026-11-27T09:00:00.000Z",
      package: "startup",
      kmPrice: 49.9,
      eurMinor: 2551,
    },
  ]);
  const [query] = asked;
  assert.deepEqual(query?.values, ["member-1", "test"]);
  assert.match(
    query?.sql ?? "",
    /user_id=\$1 AND mode=\$2 AND status='succeeded' AND gross_minor>0/,
  );
  assert.match(query?.sql ?? "", /ORDER BY paid_at DESC, id LIMIT 24/);
});

test("a PDF is read for the member's own payment only; anything else is as absent as a missing one", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 fixture");
  const dodoCalls: string[] = [];
  const dodo = createDodoClient(config, async (url) => {
    dodoCalls.push(url);
    return new Response(pdf, { headers: { "Content-Type": "application/pdf" } });
  });
  const pool = (found: boolean) => ({
    async query(sql: string, values: unknown[]) {
      assert.match(sql, /WHERE id=\$1 AND user_id=\$2 AND mode=\$3 AND status='succeeded'/);
      assert.deepEqual(values, [paymentId, "member-1", "test"]);
      return { rows: found ? [{ dodo_payment_id: "pay_fixture_1", day: "2026-11-27" }] : [] };
    },
  });
  const read = await readInvoice(
    { pool: pool(true) as never, config, dodo },
    "member-1",
    paymentId,
  );
  assert.equal(read.fileName, "AhiBizz-racun-2026-11-27.pdf");
  assert.equal(new TextDecoder().decode(read.bytes), "%PDF-1.7 fixture");
  assert.deepEqual(dodoCalls, ["https://test.dodopayments.com/invoices/payments/pay_fixture_1"]);
  // Another member's payment and a payment that does not exist give the same answer.
  await assert.rejects(
    readInvoice({ pool: pool(false) as never, config, dodo }, "member-1", paymentId),
    (error) =>
      error instanceof AccountAccessError && error.status === 404 && error.code === "NOT_FOUND",
  );
  await assert.rejects(
    readInvoice({ pool: pool(true) as never, config, dodo }, "member-1", "pay_fixture_1"),
    (error) => error instanceof AccountAccessError && error.status === 400,
  );
  assert.equal(dodoCalls.length, 1);
  // What Dodo sends must be a PDF.
  const html = createDodoClient(config, async () => new Response("<html>"));
  await assert.rejects(
    readInvoice({ pool: pool(true) as never, config, dodo: html }, "member-1", paymentId),
    (error) => error instanceof DodoError && error.code === "DODO_INVALID_RESPONSE",
  );
});

function members(change: Partial<BillingMembers> = {}): BillingMembers {
  const none = async () => {
    throw new Error("not part of this case");
  };
  return {
    state: none,
    cancel: none,
    change: none,
    cancelChange: none,
    card: none,
    invoices: async () => ({ invoices: [] }),
    invoice: none,
    ...change,
  } as BillingMembers;
}
const handlers = (change?: Partial<BillingMembers>) =>
  createMemberHandlers(() => ({ members: members(change), origin }));

test("the invoice route hands on the bytes with its own headers and no trace of Dodo", async () => {
  const bytes = new TextEncoder().encode("%PDF-1.7 fixture");
  const asked: string[] = [];
  const invoice = handlers({
    async invoice(_headers, id) {
      asked.push(id);
      return { bytes, fileName: "AhiBizz-racun-2026-11-27.pdf" };
    },
  }).invoice;
  const response = await invoice(
    new Request(`${origin}/api/checkout/membership/invoices/${paymentId}`),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(asked, [paymentId]);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(
    response.headers.get("content-disposition"),
    'attachment; filename="AhiBizz-racun-2026-11-27.pdf"',
  );
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(new TextDecoder().decode(await response.arrayBuffer()), "%PDF-1.7 fixture");
  for (const [, value] of response.headers) assert.doesNotMatch(value, /dodo/i);
  // A foreign payment, and an answer from Dodo that is no PDF.
  const failing = (error: unknown) =>
    handlers({
      async invoice() {
        throw error;
      },
    }).invoice(new Request(`${origin}/api/checkout/membership/invoices/${paymentId}`));
  const missing = await failing(new AccountAccessError(404, "NOT_FOUND"));
  assert.deepEqual([missing.status, await missing.json()], [404, { code: "NOT_FOUND" }]);
  const broken = await failing(new DodoError(502, "DODO_INVALID_RESPONSE"));
  assert.deepEqual([broken.status, await broken.json()], [502, { code: "CHECKOUT_UNAVAILABLE" }]);
  const query = await handlers().invoice(
    new Request(`${origin}/api/checkout/membership/invoices/${paymentId}?url=https://x.example`),
  );
  assert.equal(query.status, 400);
});

test("the interfaces of Moj paket: off is 404, a change needs our origin, a body only where one is read", async () => {
  const off = createMemberHandlers(() => "off");
  for (const [handler, method] of [
    [off.state, "GET"],
    [off.cancel, "POST"],
    [off.change, "POST"],
    [off.cancelChange, "DELETE"],
    [off.card, "POST"],
    [off.invoices, "GET"],
    [off.invoice, "GET"],
  ] as const) {
    const response = await handler(new Request(`${origin}/api/checkout/membership`, { method }));
    assert.deepEqual([response.status, await response.json()], [404, { code: "NOT_FOUND" }]);
  }
  const state = { standing: "paid" };
  const got: unknown[] = [];
  const on = handlers({
    state: async () => state as never,
    cancel: async () => state as never,
    change: async (_headers, input) => {
      got.push(input);
      return state as never;
    },
    cancelChange: async () => state as never,
    card: async () => ({ checkoutUrl: "https://test.checkout.dodopayments.com/x", mode: "test" }),
  });
  const send = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
    new Request(`${origin}/api/checkout/membership/x`, {
      method,
      headers: {
        Origin: origin,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  assert.equal((await on.state(new Request(`${origin}/api/checkout/membership`))).status, 200);
  assert.equal((await on.cancel(send("POST", {}))).status, 200);
  assert.equal((await on.card(send("POST", {}))).status, 200);
  assert.equal((await on.change(send("POST", { package: "business" }))).status, 200);
  assert.deepEqual(got, [{ package: "business" }]);
  // DELETE reads no body and asks for no content type, but still for our origin.
  assert.equal((await on.cancelChange(send("DELETE"))).status, 200);
  for (const handler of [on.cancel, on.change, on.card]) {
    const foreign = await handler(send("POST", {}, { Origin: "https://evil.example" }));
    assert.deepEqual([foreign.status, await foreign.json()], [403, { code: "INVALID_ORIGIN" }]);
    const typed = await handler(send("POST", {}, { "Content-Type": "text/plain" }));
    assert.deepEqual([typed.status, await typed.json()], [415, { code: "INVALID_CONTENT_TYPE" }]);
  }
  const foreign = await on.cancelChange(
    send("DELETE", undefined, { Origin: "https://evil.example" }),
  );
  assert.equal(foreign.status, 403);
  // "{}" means exactly that.
  const extra = await on.cancel(send("POST", { now: true }));
  assert.deepEqual([extra.status, await extra.json()], [400, { code: "INVALID_INPUT" }]);
  for (const response of [await on.state(new Request(`${origin}/x`)), extra, foreign])
    assert.equal(response.headers.get("cache-control"), "no-store");
});

test("the three reminders say exactly what was written, and nothing about a badge being given", () => {
  const until = "27. 12. 2026.";
  const price =
    "Nakon toga Basic košta 29,90 KM (15,29 €) mjesečno. Naplaćuje se u eurima, karticom, na webu.";
  const kept =
    "Ako tada ne platiš, ništa se ne briše; samo ne možeš dodati novu djelatnost, sobu ni vozilo dok ne platiš.";
  const note = "Članarina ne daje oznaku provjere ni Halal oznaku.";
  assert.deepEqual(billingMailCopy("membership-free-30", until), {
    subject: "Besplatna godina ističe za 30 dana — AhiBizz",
    title: "Basic je besplatan do 27. 12. 2026.",
    intro: "Tvoja besplatna godina Basic članarine ističe 27. 12. 2026.",
    paragraphs: [price, kept],
    note,
  });
  assert.deepEqual(billingMailCopy("membership-free-7", until), {
    subject: "Besplatna godina ističe za 7 dana — AhiBizz",
    title: "Još 7 dana besplatno",
    intro: "Tvoja besplatna godina Basic članarine ističe 27. 12. 2026.",
    paragraphs: [price, kept],
    note,
  });
  assert.deepEqual(billingMailCopy("membership-free-ended", until), {
    subject: "Besplatna godina je istekla — AhiBizz",
    title: "Besplatna godina je istekla",
    intro: "Basic više nije besplatan.",
    paragraphs: [
      "Basic košta 29,90 KM (15,29 €) mjesečno. Naplaćuje se u eurima, karticom, na webu.",
      "Ništa nije obrisano. Dok ne platiš, ne možeš dodati novu djelatnost, sobu ni vozilo.",
    ],
    note,
  });
  for (const kind of [
    "membership-free-30",
    "membership-free-7",
    "membership-free-ended",
  ] as const) {
    const message = billingMailContent({ kind, url: `${origin}/naplata`, until });
    assert.ok(message.html.includes("Plati Basic"));
    assert.ok(message.text.includes(`${origin}/naplata`));
    assert.ok(message.html.includes(`${origin}/naplata`));
    assert.ok(message.text.includes(note));
  }
});
