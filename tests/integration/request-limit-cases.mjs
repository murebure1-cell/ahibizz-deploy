import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createBookingService } from "../../src/server/booking/index.ts";
import { createBookingHttpHandler } from "../../src/server/booking-http.ts";
import { createRentalService } from "../../src/server/rentals/service.ts";
import { createRentalHttpHandler } from "../../src/server/rentals-http.ts";
import { createStayService } from "../../src/server/stays/service.ts";
import { createStayHttpHandler } from "../../src/server/stays-http.ts";

/** One business that takes appointments, guests and cars: what a member's requests share there. */
export async function testRequestLimits(
  t,
  { pool, accounts, auth, directory, baseURL, operator, owner, customer },
) {
  const day = 86_400_000;
  const midnight = Math.ceil(Date.now() / day) * day;
  const at = (days, hour = 0) => new Date(midnight + days * day + hour * 3_600_000).toISOString();
  let clock = midnight;
  const now = () => new Date(clock);
  const bookings = createBookingService({ accounts, auth, pool, now });
  const handlers = {
    booking: createBookingHttpHandler({ service: bookings, baseURL }),
    stays: createStayHttpHandler(createStayService({ auth, pool, now }), baseURL),
    rentals: createRentalHttpHandler(createRentalService({ auth, pool, now }), baseURL),
  };
  async function send(actor, path, body, key) {
    const headers = new Headers(actor.headers);
    headers.set("origin", baseURL);
    headers.set("content-type", "application/json");
    headers.set("X-AhiBizz-Account-ID", actor.user.id);
    if (key) headers.set("idempotency-key", key);
    const response = await handlers[path.split("/")[0]](
      new Request(new URL(`/api/${path}`, baseURL), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
    const data = await response.json();
    return { status: response.status, code: data.code, data, headers: response.headers };
  }
  const category = await directory.createCategory(operator.headers, {
    name: "Granice zahtjeva",
    slug: "granice-zahtjeva",
    parentId: null,
    accommodation: true,
    vehicleRental: true,
  });
  let business = await directory.create(
    owner.headers,
    {
      title: "Sve troje na jednom mjestu",
      categoryId: category.id,
      subcategoryId: null,
      description: "Izolirana proba granica.",
      contactEmail: null,
      contactPhone: null,
      websiteUrl: null,
      addressLine: null,
      city: "Tuzla",
      countryCode: "BA",
      latitude: 44.5384,
      longitude: 18.6671,
    },
    randomUUID(),
  );
  business = await directory.publish(owner.headers, business.id, {
    expectedVersion: business.version,
  });
  await directory.moderate(operator.headers, business.id, {
    expectedVersion: business.version,
    status: "published",
  });
  const settings = await bookings.saveSettings(owner.headers, business.id, {
    expectedVersion: 0,
    enabled: true,
    timezone: "UTC",
    windows: Array.from({ length: 7 }, (_, index) => ({
      weekday: index + 1,
      startMinute: 540,
      endMinute: 1020,
    })),
    services: [{ name: "Pregled", durationMinutes: 60, priceMinor: 1000, active: true }],
  });
  const unit = (
    await send(owner, `stays/owner/${business.id}`, {
      id: randomUUID(),
      expectedVersion: 0,
      name: "Soba",
      type: "room",
      beds: 2,
      description: null,
      priceMinor: 5000,
      enabled: true,
    })
  ).data.unit;
  const car = (
    await send(owner, `rentals/owner/${business.id}`, {
      id: randomUUID(),
      expectedVersion: 0,
      name: "Golf",
      brand: "Volkswagen",
      model: "Golf",
      seats: 5,
      fuel: "petrol",
      transmission: "manual",
      description: null,
      priceMinor: 2500,
      priceUnit: "day",
      enabled: true,
    })
  ).data.vehicle;
  assert.ok(unit && car);

  const appointment = (days, key = randomUUID()) =>
    send(
      customer,
      `booking/businesses/${business.id}/requests`,
      {
        serviceId: settings.services[0].id,
        startsAt: at(days, 9),
        configurationVersion: settings.version,
      },
      key,
    );
  const stay = (from, to, actor = customer, action = "request", requestId = randomUUID()) =>
    send(actor, `stays/${action}/${business.id}/${unit.id}`, {
      checkIn: at(from).slice(0, 10),
      checkOut: at(to).slice(0, 10),
      expectedUnitVersion: unit.version,
      requestId,
    });
  const rental = (from, to, actor = customer, action = "request") =>
    send(actor, `rentals/${action}/${business.id}/${car.id}`, {
      startsAt: at(from, 10),
      endsAt: at(to, 10),
      expectedVehicleVersion: car.version,
      requestId: randomUUID(),
    });
  const each = async (days) => [
    await appointment(days),
    await stay(days, days + 1),
    await rental(days, days + 1),
  ];
  const block = (actor, target, blocked) =>
    pool.query(
      `INSERT INTO people_block(actor_id,target_id,blocked) VALUES($1,$2,$3)
       ON CONFLICT (actor_id,target_id) DO UPDATE SET blocked=excluded.blocked`,
      [actor.user.id, target.user.id, blocked],
    );
  const counter = `booking-request:${customer.user.id}`;
  await pool.query("DELETE FROM auth_attempt_limit WHERE key=$1", [counter]);

  await t.test("whoever is blocked on either side sends no request of any kind", async () => {
    for (const pair of [
      [owner, customer],
      [customer, owner],
    ]) {
      await block(...pair, true);
      for (const refused of await each(2))
        assert.deepEqual([refused.status, refused.code], [409, "MESSAGING_BLOCKED"]);
      await block(...pair, false);
    }
  });

  await t.test(
    "five requests of one member may wait at a business, over all three kinds",
    async () => {
      const key = randomUUID();
      const first = await appointment(2, key);
      const made = [first, await stay(2, 4), await rental(2, 3), await stay(4, 6)];
      const last = await rental(4, 5);
      assert.deepEqual(
        [...made, last].map((item) => item.status),
        [201, 201, 201, 201, 201],
      );
      for (const refused of await each(8))
        assert.deepEqual([refused.status, refused.code], [409, "TOO_MANY_WAITING_REQUESTS"]);
      // A repeat of a stored request is still answered with it.
      assert.equal((await appointment(2, key)).data.entry.id, first.data.entry.id);
      // An answered request, or one whose time has passed, no longer waits.
      await send(owner, `rentals/decide/${business.id}/${last.data.entry.id}`, {
        action: "approve",
        expectedVersion: 1,
      });
      assert.equal((await stay(6, 8)).status, 201);
      assert.equal((await rental(6, 7)).code, "TOO_MANY_WAITING_REQUESTS");
      clock = Date.parse(at(3, 11));
      const [visit, night, drive] = await each(8);
      assert.deepEqual([visit.status, night.status], [201, 201]);
      assert.equal(drive.code, "TOO_MANY_WAITING_REQUESTS");
      assert.equal(
        (await pool.query("SELECT count FROM auth_attempt_limit WHERE key=$1", [counter])).rows[0]
          .count,
        8,
        "Only the requests that were made are counted.",
      );
      // The owner's own entries are not requests.
      assert.equal((await stay(20, 21, owner, "block")).status, 201);
      assert.equal((await rental(20, 21, owner, "block")).status, 201);
    },
  );

  await t.test(
    "twenty requests in an hour over all three kinds, then 429 with a wait",
    async () => {
      for (const table of ["booking_entry", "stay_booking", "rental_booking"])
        await pool.query(
          `UPDATE ${table} SET status='declined' WHERE business_id=$1 AND kind='customer'`,
          [business.id],
        );
      await pool.query("UPDATE auth_attempt_limit SET count=17 WHERE key=$1", [counter]);
      assert.deepEqual(
        (await each(30)).map((item) => item.status),
        [201, 201, 201],
      );
      for (const refused of await each(32)) {
        assert.deepEqual([refused.status, refused.code], [429, "TOO_MANY_REQUESTS"]);
        const wait = Number(refused.headers.get("retry-after"));
        assert.ok(Number.isInteger(wait) && wait > 0 && wait <= 3600);
      }
      await pool.query("DELETE FROM auth_attempt_limit WHERE key=$1", [counter]);
    },
  );

  await t.test("a member asks for at most 366 days; the owner may block for longer", async () => {
    assert.equal((await stay(40, 407)).code, "INVALID_STAY_INTERVAL");
    assert.equal((await rental(40, 407)).code, "INVALID_RENTAL_INTERVAL");
    assert.equal((await stay(40, 406)).status, 201);
    assert.equal((await rental(40, 406)).status, 201);
    assert.equal((await stay(410, 1200, owner, "block")).status, 201);
    assert.equal((await rental(410, 1200, owner, "block")).status, 201);
  });
}
