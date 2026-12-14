import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  appointmentActions,
  appointmentPath,
  type CustomerAppointment,
  cancelTexts,
  readAppointmentAddress,
} from "../src/lib/customer-appointment";
import { catalog } from "../src/lib/i18n/catalog";

const id = "de3e4e43-fe01-4766-9a95-d91c37417c68";
const place = {
  addressLine: "Zmaja od Bosne 40",
  city: "Sarajevo",
  latitude: 43.85,
  longitude: 18.39,
  categoryName: "Servisi",
};
const now = new Date("2026-12-12T10:00:00.000Z");

function appointment(more: Partial<CustomerAppointment> = {}) {
  return {
    kind: "service" as const,
    status: "confirmed" as const,
    startsAt: "2026-12-15T08:30:00.000Z",
    endsAt: "2026-12-15T09:00:00.000Z",
    timezone: "Europe/Sarajevo",
    place,
    ...more,
  };
}

test("an appointment's own screen has one address per kind and reads only that", () => {
  assert.equal(appointmentPath("service", id), `/nalog/termini/usluga/${id}`);
  assert.equal(appointmentPath("rental", id), `/nalog/termini/najam/${id}`);
  assert.equal(appointmentPath("stay", id), `/nalog/termini/boravak/${id}`);
  assert.deepEqual(readAppointmentAddress("usluga", id), { kind: "service", id });
  assert.deepEqual(readAppointmentAddress("boravak", id.toUpperCase()), { kind: "stay", id });
  for (const [word, value] of [
    ["service", id],
    ["termin", id],
    ["usluga", "1"],
    ["usluga", `${id}/x`],
    ["usluga", "' OR 1=1 --"],
    [undefined, id],
    ["najam", undefined],
  ])
    assert.equal(readAppointmentAddress(word, value), null);
});

test("what waits or is agreed can be given up until it begins", () => {
  for (const status of ["requested", "confirmed"] as const)
    assert.equal(appointmentActions(appointment({ status }), now).cancel, true, status);
  for (const status of ["declined", "cancelled", "completed"] as const)
    assert.equal(appointmentActions(appointment({ status }), now).cancel, false, status);
  // Begun: a service and a rental by the minute, as their cards and the server hold it.
  const begun = appointment({ startsAt: "2026-12-12T09:30:00.000Z" });
  assert.equal(appointmentActions(begun, now).cancel, false);
  assert.equal(appointmentActions({ ...begun, kind: "rental" }, now).cancel, false);
  // A stay can still be given up on its arrival day, on the clock of the business.
  const stay = appointment({ kind: "stay", startsAt: "2026-12-12", endsAt: "2026-12-14" });
  assert.equal(appointmentActions(stay, now).cancel, true);
  assert.equal(appointmentActions({ ...stay, startsAt: "2026-12-11" }, now).cancel, false);
  // 23:30 in Sarajevo on the 11th is still the 11th there.
  assert.equal(
    appointmentActions({ ...stay, startsAt: "2026-12-11" }, new Date("2026-12-11T22:30:00.000Z"))
      .cancel,
    true,
  );
});

test("the way there is offered while it is ahead and the place is known; a review once held", () => {
  assert.equal(appointmentActions(appointment(), now).directions, true);
  assert.equal(appointmentActions(appointment({ place: null }), now).directions, false);
  assert.equal(
    appointmentActions(appointment({ place: { ...place, latitude: null } }), now).directions,
    false,
  );
  assert.equal(appointmentActions(appointment({ status: "cancelled" }), now).directions, false);
  const held = appointment({
    startsAt: "2026-12-02T08:00:00.000Z",
    endsAt: "2026-12-02T09:00:00.000Z",
  });
  assert.deepEqual(appointmentActions({ ...held, status: "completed" }, now), {
    cancel: false,
    directions: false,
    review: true,
    over: true,
  });
  // A stay and a rental have no "held" state: agreed and behind us reads the same.
  assert.equal(appointmentActions({ ...held, kind: "rental" }, now).review, true);
  assert.equal(appointmentActions({ ...held, status: "declined" }, now).review, false);
  assert.equal(appointmentActions(appointment(), now).review, false);
  const stayed = appointment({ kind: "stay", startsAt: "2026-12-08", endsAt: "2026-12-12" });
  assert.equal(appointmentActions(stayed, now).review, true);
  assert.equal(appointmentActions({ ...stayed, endsAt: "2026-12-13" }, now).review, false);
});

test("a person gives an appointment up in a sheet; the owner's cards keep the two presses", () => {
  for (const { question, note } of Object.values(cancelTexts)) {
    assert.ok(catalog[question], question);
    assert.ok(catalog[note], note);
  }
  const read = (path: string) => readFileSync(path, "utf8");
  // The person's own cards and the detail ask in the sheet.
  assert.match(read("src/components/booking/CustomerAppointments.tsx"), /<CancelInSheet/);
  assert.doesNotMatch(read("src/components/booking/CustomerAppointments.tsx"), /CancelAppointment/);
  assert.match(read("src/components/booking/AppointmentDetail.tsx"), /<CancelInSheet/);
  for (const file of [
    "src/components/stays/StayEntries.tsx",
    "src/components/rentals/RentalEntries.tsx",
  ]) {
    const source = read(file);
    const customer = source.slice(source.indexOf("if (!owner)"), source.indexOf("<OwnerCard"));
    assert.match(customer, /<CancelInSheet/, file);
    assert.doesNotMatch(customer, /<CancelAppointment/, file);
    assert.match(source.slice(source.indexOf("<OwnerCard")), /<CancelAppointment/, file);
  }
  const card = read("src/components/booking/AppointmentCard.tsx");
  const sheet = card.slice(
    card.indexOf("export function CancelInSheet"),
    card.indexOf("export function CancelAppointment"),
  );
  assert.match(sheet, /<Sheet open=\{open\}/);
  assert.match(sheet, /button-danger/);
  assert.doesNotMatch(sheet, /Sigurno/);
  // The product document describes the sheet, not the old question on the button.
  const product = read("docs/PROIZVOD.md");
  assert.match(product, /„Otkaži” otvara list s dna ekrana/);
  assert.match(product, /„Da, otkaži” i „Ne, zadrži”/);
});

test("the detail reads one appointment for its own customer and changes nothing", () => {
  const source = readFileSync("src/server/customer-appointment.ts", "utf8");
  assert.equal(source.match(/kind = 'customer'/g)?.length, 3);
  assert.match(source, /e\.customer_user_id = \$1/);
  assert.equal(source.match(/e\.customer_id = \$1/g)?.length, 2);
  assert.match(source, /publicBusinessWhere/);
  assert.doesNotMatch(source, /\b(INSERT|UPDATE|DELETE)\b/);
  const page = readFileSync("src/app/(public)/nalog/termini/[vrsta]/[id]/page.tsx", "utf8");
  assert.match(page, /await requireOpen\(\);/);
  assert.match(page, /robots: \{ index: false, follow: false \}/);
  assert.match(page, /account\.profile\.id, address\.kind, address\.id/);
  assert.match(page, /if \(appointment === null\) notFound\(\);/);
});
