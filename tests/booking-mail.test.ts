import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import { readCalendarTarget } from "../src/lib/business-today";
import { type BookingEmail, createSmtpSender, emailContent } from "../src/server/auth/mail";
import {
  announceBookingChange,
  type BookingChange,
  type BookingMailRow,
  bookingMailFor,
  sendBookingMail,
} from "../src/server/booking-mail";
import {
  bookingMailAt,
  bookingMailCopy,
  bookingMailDate,
  bookingMailEvent,
  bookingMailSpan,
} from "../src/server/mail/booking";
import { mailExamples } from "../src/server/mail/examples";
import { emailLogoCid } from "../src/server/mail/layout";

const baseURL = "https://ahibizz.example";
const businessId = "00000000-0000-4000-8000-0000000000b1";
const bookingId = "00000000-0000-4000-8000-0000000000c1";
const activityId = "00000000-0000-4000-8000-0000000000a1";

function row(overrides: Partial<BookingMailRow> = {}): BookingMailRow {
  return {
    id: activityId,
    action: "request",
    owner_side: true,
    business_id: businessId,
    email: "vlasnik@example.invalid",
    role: "member",
    founder: false,
    approval: "approved",
    emailVerified: true,
    business_title: "Studio <Primjer>",
    item: "Klasična masaža",
    starts_at: new Date("2027-06-18T08:00:00Z"),
    ends_at: new Date("2027-06-18T08:45:00Z"),
    timezone: "Europe/Sarajevo",
    check_in: null,
    check_out: null,
    ...overrides,
  };
}
const change = (overrides: Partial<BookingChange> = {}): BookingChange => ({
  category: "service",
  bookingId,
  version: 1,
  previousStatus: null,
  ...overrides,
});

test("who gets which mail for each committed change", () => {
  assert.equal(bookingMailEvent("request", true, null), "owner-requested");
  assert.equal(bookingMailEvent("cancel", true, "confirmed"), "owner-cancelled");
  assert.equal(bookingMailEvent("cancel", true, "requested"), "owner-cancelled");
  assert.equal(bookingMailEvent("approve", false, "requested"), "customer-confirmed");
  assert.equal(bookingMailEvent("decline", false, "requested"), "customer-declined");
  assert.equal(bookingMailEvent("cancel", false, "confirmed"), "customer-cancelled");
  // An undecided request the owner cancels reads as declined, not as a cancelled appointment.
  assert.equal(bookingMailEvent("cancel", false, "requested"), "customer-declined");
  // Not part of the mails sent now.
  assert.equal(bookingMailEvent("complete", false, "confirmed"), null);
  assert.equal(bookingMailEvent("approve", true, "requested"), null);
  assert.equal(bookingMailEvent("request", false, null), null);
});

test("dates are written in Bosnian where the business is, without Intl month names", () => {
  assert.equal(bookingMailDate("2027-06-18"), "18. juna 2027.");
  assert.equal(bookingMailDate("2027-01-02"), "2. januara 2027.");
  assert.equal(
    bookingMailSpan(
      new Date("2027-06-18T08:00:00Z"),
      new Date("2027-06-18T08:45:00Z"),
      "Europe/Sarajevo",
    ),
    "18. juna 2027. od 10:00 do 10:45",
  );
  assert.equal(
    bookingMailSpan(
      new Date("2027-12-31T22:30:00Z"),
      new Date("2027-12-31T23:30:00Z"),
      "Europe/Sarajevo",
    ),
    "31. decembra 2027. u 23:30 do 1. januara 2028. u 00:30",
  );
  assert.equal(
    bookingMailAt(new Date("2027-06-18T07:00:00Z"), "Europe/Sarajevo"),
    "18. juna 2027. u 09:00",
  );
});

test("a new request goes to the owner with her calendar on that day", () => {
  const message = bookingMailFor(change(), row(), baseURL);
  assert.ok(message);
  assert.equal(message.to, "vlasnik@example.invalid");
  assert.equal(message.event, "owner-requested");
  assert.equal(message.mailId, activityId);
  const target = readCalendarTarget(new URL(message.url).searchParams);
  assert.deepEqual(target, { businessId, kind: "service", day: "2027-06-18" });
  const content = emailContent(message);
  assert.equal(content.subject, "Novi zahtjev za termin — AhiBizz");
  assert.ok(content.text.includes("Termin: 18. juna 2027. od 10:00 do 10:45"));
  assert.ok(content.html.includes("Studio &lt;Primjer&gt;"));
  assert.ok(content.html.includes("Otvori kalendar"));
});

test("rental and stay mails carry their own details and links", () => {
  const rental = bookingMailFor(
    change({ category: "rental", version: 2, previousStatus: "requested" }),
    row({
      action: "approve",
      owner_side: false,
      email: "kupac@example.invalid",
      item: "Gradski automobil",
      starts_at: new Date("2027-06-18T07:00:00Z"),
      ends_at: new Date("2027-06-20T13:00:00Z"),
    }),
    baseURL,
  );
  assert.ok(rental);
  assert.equal(rental.url, `${baseURL}/nalog?odjeljak=termini`);
  const rentalContent = emailContent(rental);
  assert.equal(rentalContent.subject, "Najam je potvrđen — AhiBizz");
  assert.ok(rentalContent.text.includes("Preuzimanje: 18. juna 2027. u 09:00"));
  assert.ok(rentalContent.text.includes("Vraćanje: 20. juna 2027. u 15:00"));

  const stay = bookingMailFor(
    change({ category: "stay", version: 3, previousStatus: "confirmed" }),
    row({
      action: "cancel",
      owner_side: true,
      item: "Apartman Jutro",
      starts_at: null,
      ends_at: null,
      check_in: "2027-06-18",
      check_out: "2027-06-20",
    }),
    baseURL,
  );
  assert.ok(stay);
  assert.equal(stay.event, "owner-cancelled");
  assert.deepEqual(readCalendarTarget(new URL(stay.url).searchParams), {
    businessId,
    kind: "stay",
  });
  const stayContent = emailContent(stay);
  assert.equal(stayContent.subject, "Gost je otkazao boravak — AhiBizz");
  assert.ok(stayContent.text.includes("Dolazak: 18. juna 2027."));
  assert.ok(stayContent.text.includes("Odlazak: 20. juna 2027."));
  // A request from before guests were counted says nothing of them.
  assert.equal(stayContent.text.includes("Broj osoba"), false);
});

test("a stay mail says who comes when the request says it", () => {
  const stay = (guests: Partial<BookingMailRow>) => {
    const mail = bookingMailFor(
      change({ category: "stay" }),
      row({
        item: "Apartman Jutro",
        starts_at: null,
        ends_at: null,
        check_in: "2027-06-18",
        check_out: "2027-06-20",
        ...guests,
      }),
      baseURL,
    );
    assert.ok(mail);
    return emailContent(mail).text;
  };
  assert.ok(stay({ adults: 2, children: 1 }).includes("Broj osoba: Odrasli: 2, djeca: 1"));
  const adultsOnly = stay({ adults: 2, children: 0 });
  assert.ok(adultsOnly.includes("Broj osoba: Odrasli: 2"));
  assert.equal(adultsOnly.includes("djeca"), false);
  assert.equal(stay({ adults: null, children: null }).includes("Broj osoba"), false);
  // The other kinds never carry it, whatever the row holds.
  const service = bookingMailFor(change(), row({ adults: 2, children: 1 }), baseURL);
  assert.ok(service);
  assert.equal(emailContent(service).text.includes("Broj osoba"), false);
});

test("rental mails say najam and stay mails say boravak, never termin", () => {
  for (const [category, word] of [
    ["rental", "najam"],
    ["stay", "boravak"],
  ] as const) {
    for (const event of [
      "owner-requested",
      "customer-requested",
      "customer-confirmed",
      "customer-declined",
      "customer-cancelled",
      "owner-cancelled",
    ] as const) {
      const { title, intro } = bookingMailCopy(category, event);
      assert.doesNotMatch(`${title} ${intro}`, /termin/i, `${category} ${event}`);
    }
    assert.equal(
      bookingMailCopy(category, "customer-cancelled").intro,
      `Vlasnik je otkazao prethodno potvrđeni ${word}.`,
    );
  }
  assert.equal(bookingMailCopy("rental", "owner-cancelled").title, "Korisnik je otkazao najam");
  assert.equal(bookingMailCopy("stay", "owner-cancelled").title, "Gost je otkazao boravak");
  assert.equal(
    bookingMailCopy("service", "customer-cancelled").intro,
    "Vlasnik je otkazao prethodno potvrđeni termin.",
  );
});

test("a declined or cancelled booking opens the customer's history", () => {
  for (const [action, previousStatus, subject] of [
    ["decline", "requested", "Zahtjev za termin je odbijen — AhiBizz"],
    ["cancel", "requested", "Zahtjev za termin je odbijen — AhiBizz"],
    ["cancel", "confirmed", "Termin je otkazan — AhiBizz"],
  ] as const) {
    const message = bookingMailFor(
      change({ version: 2, previousStatus }),
      row({ action, owner_side: false }),
      baseURL,
    );
    assert.ok(message);
    assert.equal(message.url, `${baseURL}/nalog?odjeljak=termini&prikaz=historija`);
    assert.equal(emailContent(message).subject, subject);
  }
});

test("the samples render exactly as the mails sent", () => {
  const message = bookingMailFor(change(), row({ business_title: "Studio Primjer" }), baseURL);
  assert.ok(message);
  const sample = mailExamples.find((entry) => entry.id === "service-owner-requested");
  assert.ok(sample?.active);
  const shown = sample.render(baseURL);
  const sent = emailContent(message);
  assert.equal(shown.subject, sent.subject);
  // The same first line and the same detail rows; only the link's business and day differ.
  assert.equal(
    shown.text.split("\n\n").slice(0, 4).join(),
    sent.text.split("\n\n").slice(0, 4).join(),
  );
  for (const id of ["service-customer-requested", "service-customer-completed"])
    assert.equal(mailExamples.find((entry) => entry.id === id)?.active, false);
});

test("nothing is sent without a recipient row, and the fake sender gets the one mail", async () => {
  const sent: BookingEmail[] = [];
  const send = async (mail: BookingEmail) => {
    sent.push(mail);
  };
  const empty = { query: async () => ({ rows: [] }) };
  assert.equal(await sendBookingMail(empty, baseURL, send, change()), "none");
  let values: unknown[] = [];
  const one = {
    query: async (text: string, params: unknown[]) => {
      values = params;
      assert.match(text, /r\.erased_at IS NULL/);
      assert.match(text, /r\.approval = 'approved'/);
      return { rows: [row()] };
    },
  };
  assert.equal(await sendBookingMail(one, baseURL, send, change(), false), "sent");
  assert.deepEqual(values, ["service", bookingId, 1]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.to, "vlasnik@example.invalid");
  const completed = {
    query: async () => ({ rows: [row({ action: "complete", owner_side: false })] }),
  };
  assert.equal(await sendBookingMail(completed, baseURL, send, change(), false), "none");
  assert.equal(sent.length, 1);
});

test("before opening only an approved, verified administrator or founder gets booking mail", async () => {
  const sent: BookingEmail[] = [];
  const send = async (mail: BookingEmail) => {
    sent.push(mail);
  };
  const recipients: [Partial<BookingMailRow>, "sent" | "none"][] = [
    [{}, "none"],
    [{ action: "approve", owner_side: false }, "none"],
    [{ role: "owner" }, "sent"],
    [{ founder: true, action: "approve", owner_side: false }, "sent"],
    [{ role: "owner", emailVerified: false }, "none"],
    [{ founder: true, approval: "suspended" }, "none"],
  ];
  for (const [recipient, expected] of recipients) {
    const pool = { query: async () => ({ rows: [row(recipient)] }) };
    assert.equal(await sendBookingMail(pool, baseURL, send, change(), true), expected);
  }
  assert.deepEqual(
    sent.map((mail) => mail.event),
    ["owner-requested", "customer-confirmed"],
  );
});

test("a notifier's fault never reaches the committed request", () => {
  const errors = console.error;
  console.error = () => {};
  try {
    announceBookingChange(() => {
      throw new Error("down");
    }, change());
    announceBookingChange(undefined, change());
    announceBookingChange(() => assert.fail("no change, no call"), null);
  } finally {
    console.error = errors;
  }
});

test("the SMTP sender keeps one Message-ID per booking mail and the inline logo", async (t) => {
  const local = nodemailer.createTransport({ streamTransport: true, buffer: true });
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
  const message = bookingMailFor(change(), row(), baseURL);
  assert.ok(message);
  await send(message);
  assert.ok(raw.includes(`Message-ID: <booking-${activityId}@example.invalid>`));
  assert.match(raw, /Reply-To:[^\r\n]*<podrska@ahibizz\.com>/i);
  assert.ok(raw.includes(`Content-ID: <${emailLogoCid}>`));
});
