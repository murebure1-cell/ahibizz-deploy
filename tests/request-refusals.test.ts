import assert from "node:assert/strict";
import test from "node:test";
import { rentalError } from "../src/components/rentals/rental-client";
import { stayError } from "../src/components/stays/stay-client";
import { BookingRequestError, bookingError } from "../src/lib/booking-client";
import { createRentalSubmissions, type RentalIntent } from "../src/lib/rental-submission";
import { createStaySubmissions, type StayIntent } from "../src/lib/stay-submission";

// What the server answers a member who is blocked or past a limit (server/request-limits.ts).
const refusals = {
  MESSAGING_BLOCKED: "Ovoj djelatnosti ne možeš poslati zahtjev.",
  TOO_MANY_WAITING_REQUESTS:
    "Već imaš pet zahtjeva koji kod ove djelatnosti čekaju odgovor. Sačekaj odgovor ili otkaži jedan od njih.",
  TOO_MANY_REQUESTS: "Previše zahtjeva u jednom satu. Pokušaj malo kasnije.",
};
const refusal = (code: string) =>
  new BookingRequestError(code, code === "TOO_MANY_REQUESTS" ? 429 : 409);

test("each limit on requests has its own sentence on all three forms", () => {
  for (const [code, text] of Object.entries(refusals))
    for (const read of [bookingError, stayError, rentalError])
      assert.equal(read(refusal(code)), text);
});

test("a repeated stay or vehicle request the server refuses frees the form", async () => {
  const shared = {
    account: "guest-a",
    businessId: "a2ac2176-0fa8-4733-99f6-e4b97837f75a",
    kind: "customer" as const,
  };
  const requestId = "d7145ddb-7949-48c5-a361-b203325c0976";
  const stay: StayIntent = {
    ...shared,
    unitId: "4997c987-8065-4840-bb94-f6cd8b134b39",
    body: {
      checkIn: "2027-04-01",
      checkOut: "2027-04-03",
      expectedUnitVersion: 2,
      requestId,
    },
  };
  const rental: RentalIntent = {
    ...shared,
    vehicleId: "76b9a6d0-e1d7-4124-ab0f-3da86c0cc3ca",
    vehicleName: "Golf",
    timezone: "Europe/Sarajevo",
    body: {
      requestId,
      expectedVehicleVersion: 2,
      startsAt: "2027-03-27T11:30:00.000Z",
      endsAt: "2027-03-28T10:30:00.000Z",
    },
  };
  const lost = async () => {
    throw new Error("response_lost");
  };
  for (const code of Object.keys(refusals)) {
    const refused = async () => {
      throw refusal(code);
    };
    const stays = createStaySubmissions(() => null);
    await assert.rejects(stays.submit(stay, lost));
    await assert.rejects(stays.retry(stay, refused), BookingRequestError);
    assert.equal(stays.pending(stay.account), null);
    const rentals = createRentalSubmissions(() => null);
    await assert.rejects(rentals.submit(rental, lost));
    await assert.rejects(rentals.retry(rental, refused), BookingRequestError);
    assert.equal(rentals.pending(rental.account), null);
  }
});
