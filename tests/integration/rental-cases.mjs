import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sendBookingMail } from "../../src/server/booking-mail.ts";
import { readNextAppointment } from "../../src/server/customer-next-appointment.ts";
import { createRentalService } from "../../src/server/rentals/service.ts";
import { createRentalHttpHandler } from "../../src/server/rentals-http.ts";
import { holdPackage as holdPackageFixture } from "./package-fixture.mjs";

export async function testVehicleRentals(
  t,
  {
    pool,
    auth,
    directory,
    baseURL,
    operator,
    owner,
    customer,
    other,
    unrelatedBusiness,
    waitForTwoWriters,
  },
) {
  const parent = await directory.createCategory(operator.headers, {
    name: "Najam vozila",
    slug: "rental-fixture",
    parentId: null,
    vehicleRental: true,
  });
  const category = await directory.createCategory(operator.headers, {
    name: "Gradska vozila",
    slug: "rental-fixture-city",
    parentId: parent.id,
  });
  assert.equal(category.vehicleRental, true);
  let agency = await directory.create(
    owner.headers,
    {
      title: "Agencija za probu",
      categoryId: parent.id,
      subcategoryId: category.id,
      description: "Izolirana rent-a-car djelatnost.",
      contactEmail: "agency@booking-fixture.invalid",
      contactPhone: "+38761123456",
      websiteUrl: null,
      addressLine: "Testna ulica 5",
      city: "Tuzla",
      countryCode: "BA",
      latitude: 44.5384,
      longitude: 18.6671,
    },
    randomUUID(),
  );
  agency = await directory.publish(owner.headers, agency.id, { expectedVersion: agency.version });
  agency = await directory.moderate(operator.headers, agency.id, {
    status: "published",
    expectedVersion: agency.version,
  });
  // Only hour/minute inputs and non-rounded pickup/return times are used here.
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  day.setUTCDate(day.getUTCDate() + 8);
  const at = (hour, minute = 0) =>
    new Date(day.getTime() + (hour * 60 + minute) * 60000).toISOString();
  let clock = day.getTime() - 86400000;
  const service = createRentalService({ auth, pool, now: () => new Date(clock) });
  const handler = createRentalHttpHandler(service, baseURL);
  async function http(path, actor, body, expectedAccount = actor?.user.id) {
    const headers = new Headers(actor?.headers);
    headers.set("origin", baseURL);
    if (expectedAccount) headers.set("X-AhiBizz-Account-ID", expectedAccount);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await handler(
      new Request(new URL(`/api/rentals/${path}`, baseURL), {
        method: body === undefined ? "GET" : "POST",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    assert.equal(response.headers.get("cache-control"), "no-store");
    return { status: response.status, data: await response.json() };
  }
  const carFields = (name, priceUnit = "hour") => ({
    id: randomUUID(),
    expectedVersion: 0,
    name,
    brand: "Toyota",
    model: "Corolla",
    year: 2022,
    seats: 5,
    fuel: "hybrid",
    transmission: "automatic",
    description: null,
    priceMinor: 2500,
    priceUnit,
    enabled: true,
  });
  const firstFields = carFields("Toyota bijela");
  const ownerPath = `owner/${agency.id}`;
  const publicPath = `public/${agency.id}`;
  const ask = (car, startsAt = at(10, 15), endsAt = at(12, 45)) => ({
    startsAt,
    endsAt,
    requestId: randomUUID(),
    expectedVehicleVersion: car.version,
  });
  const request = (car, actor, input) => http(`request/${agency.id}/${car.id}`, actor, input);
  const decide = (entry, actor, action) =>
    http(`decide/${agency.id}/${entry.id}`, actor, {
      action,
      expectedVersion: entry.version,
    });
  const calendarPath = (which, car, from = at(0), to = at(24)) =>
    `${which}/${car.id}/calendar?${new URLSearchParams({ from, to })}`;
  const availabilityPath = (which, car, from = at(0), to = at(24 * 400)) =>
    `${which}/${car.id}/availability?${new URLSearchParams({ from, to })}`;
  async function concurrent(attempts) {
    const locker = await pool.connect();
    let writes;
    try {
      await locker.query("BEGIN");
      await locker.query("SELECT id FROM directory_business WHERE id=$1 FOR UPDATE", [agency.id]);
      writes = Promise.all(attempts.map((start) => start()));
      await waitForTwoWriters();
    } finally {
      try {
        await locker.query("ROLLBACK");
      } finally {
        locker.release();
      }
      if (writes) await writes;
    }
    return writes;
  }
  const holdPackage = (account, pkg) => holdPackageFixture(pool, account, pkg, operator);
  // The guests of these cases have used up most of their hour in the cases before.
  await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'booking-request:%'");
  let first, second, third, secondFields, winner, winnerActor, loserActor, winningInput;
  await t.test(
    "rental catalogue verifies the owner's session and grants cars by package under concurrency",
    async () => {
      assert.equal((await http(ownerPath)).status, 401);
      assert.equal((await http(ownerPath, customer)).status, 403);
      assert.equal(
        (await http(ownerPath, owner, undefined, customer.user.id)).data.code,
        "ACCOUNT_IDENTITY_CHANGED",
      );
      assert.equal((await http(`public/${unrelatedBusiness}`)).data.eligible, false);
      assert.equal((await http(ownerPath, owner)).data.eligible, true);
      assert.equal((await http(ownerPath, customer, firstFields)).status, 403);
      const saved = await http(ownerPath, owner, firstFields);
      assert.equal(saved.status, 200, JSON.stringify(saved.data));
      first = saved.data.vehicle;
      assert.equal((await http(ownerPath, owner, firstFields)).data.vehicle.id, first.id);
      // Basic lists one car per business.
      assert.deepEqual((await http(ownerPath, owner)).data.allowance, {
        package: "basic",
        limit: 1,
      });
      assert.equal((await http(publicPath)).data.allowance, undefined);
      assert.equal(
        (await http(ownerPath, owner, carFields("Drugo vozilo"))).data.code,
        "RENTAL_LIMIT",
      );
      // Startup lists three; the last free place goes to one of two concurrent additions.
      await holdPackage(owner, "startup");
      assert.deepEqual((await http(ownerPath, owner)).data.allowance, {
        package: "startup",
        limit: 3,
      });
      secondFields = carFields("Toyota crvena", "day");
      const added = await http(ownerPath, owner, secondFields);
      assert.equal(added.status, 200, JSON.stringify(added.data));
      second = added.data.vehicle;
      const attempts = [carFields("Toyota siva", "day"), carFields("Toyota plava", "day")];
      const result = await concurrent(attempts.map((input) => () => http(ownerPath, owner, input)));
      assert.deepEqual(result.map((r) => r.status).sort(), [200, 409]);
      assert.equal(result.find((r) => r.status === 409).data.code, "RENTAL_LIMIT");
      third = result.find((r) => r.status === 200).data.vehicle;
      assert.equal(
        (await http(ownerPath, owner, carFields("Četvrto vozilo"))).data.code,
        "RENTAL_LIMIT",
      );
      // Back on Basic the business keeps its three cars but cannot add one.
      await holdPackage(owner, "basic");
      assert.equal((await http(ownerPath, owner)).data.vehicles.length, 3);
      assert.equal(
        (await http(ownerPath, owner, carFields("Peto vozilo"))).data.code,
        "RENTAL_LIMIT",
      );
      // Business shows no package ceiling, only the technical one.
      await holdPackage(owner, "business");
      assert.deepEqual((await http(ownerPath, owner)).data.allowance, {
        package: "business",
        limit: 200,
      });
      await holdPackage(owner, "startup");
      assert.deepEqual(
        (await http(publicPath)).data.vehicles.map((v) => v.id),
        [first.id, second.id, third.id],
      );
      assert.deepEqual((await http(calendarPath(publicPath, first))).data.entries, []);
    },
  );

  await t.test(
    "two customers at the same pickup time obtain a single hold, safely replay it, and cannot approve it",
    async () => {
      const actors = [customer, other];
      const inputs = actors.map(() => ask(first));
      assert.equal((await request(first, owner, inputs[0])).data.code, "SELF_BOOKING_NOT_ALLOWED");
      assert.equal((await request(first, undefined, inputs[0])).status, 401);
      const result = await concurrent(
        actors.map((actor, i) => () => request(first, actor, inputs[i])),
      );
      assert.deepEqual(result.map((r) => r.status).sort(), [201, 409], JSON.stringify(result));
      const index = result.findIndex((r) => r.status === 201);
      winner = result[index].data.entry;
      winnerActor = actors[index];
      loserActor = actors[1 - index];
      winningInput = inputs[index];
      assert.equal(result[1 - index].data.code, "RENTAL_OVERLAP");
      assert.equal(winner.totalMinor, 7500);
      assert.equal(winner.status, "requested");
      assert.equal((await request(first, winnerActor, winningInput)).data.entry.id, winner.id);
      assert.equal(
        (await request(first, winnerActor, { ...winningInput, endsAt: at(14) })).data.code,
        "REQUEST_CONFLICT",
      );
      const range = { startsAt: at(10, 15), endsAt: at(12, 45) };
      assert.deepEqual((await http(calendarPath(publicPath, first))).data.entries, [range]);
      assert.deepEqual((await http(availabilityPath(publicPath, first))).data, {
        available: false,
      });
      assert.deepEqual((await http(availabilityPath(publicPath, second))).data, {
        available: true,
      });
      assert.deepEqual((await http(availabilityPath(publicPath, first, at(12, 45), at(15)))).data, {
        available: true,
      });
      assert.deepEqual((await http(calendarPath(publicPath, first, at(11), at(12)))).data.entries, [
        { startsAt: at(11), endsAt: at(12) },
      ]);
      assert.equal((await http(calendarPath(ownerPath, first), winnerActor)).status, 403);
      assert.equal(
        (await http(calendarPath(ownerPath, first), owner)).data.entries[0].customerName,
        winnerActor.user.name,
      );
      assert.equal((await http("mine", winnerActor)).data.entries[0].id, winner.id);
      assert.equal(
        (await http("mine?view=upcoming&page=1", winnerActor)).data.entries[0].id,
        winner.id,
      );
      assert.deepEqual((await http("mine?view=history&page=1", winnerActor)).data.entries, []);
      assert.equal((await http("mine?view=history&page=0", winnerActor)).status, 400);
      assert.equal((await http("mine?view=history&view=upcoming", winnerActor)).status, 400);
      const beforeBoundary = clock;
      try {
        clock = Date.parse(winner.endsAt) - 1;
        assert.equal((await http("mine?view=upcoming", winnerActor)).data.entries[0].id, winner.id);
        clock += 1;
        assert.deepEqual((await http("mine?view=upcoming", winnerActor)).data.entries, []);
        assert.equal((await http("mine?view=history", winnerActor)).data.entries[0].id, winner.id);
      } finally {
        clock = beforeBoundary;
      }
      assert.deepEqual((await http("mine", loserActor)).data.entries, []);
      assert.equal((await decide(winner, winnerActor, "approve")).status, 403);
      assert.equal((await decide(winner, loserActor, "cancel")).status, 404);
      assert.equal(
        (await request(first, loserActor, ask(first, at(12, 44), at(13)))).data.code,
        "RENTAL_OVERLAP",
      );
    },
  );

  await t.test(
    "different cars may overlap, the return instant is free, and the database itself excludes duplicate occupancy",
    async () => {
      const results = await Promise.all([
        request(second, loserActor, ask(second)),
        request(first, loserActor, ask(first, at(12, 45), at(15))),
      ]);
      assert.deepEqual(
        results.map((r) => r.status),
        [201, 201],
      );
      assert.equal(results[0].data.entry.totalMinor, 2500);
      assert.equal((await http(calendarPath(publicPath, second))).data.entries.length, 1);
      assert.equal((await http(calendarPath(publicPath, first))).data.entries.length, 2);
      // A separate writer cannot bypass the vehicle/time exclusion by supplying a fresh command id.
      await assert.rejects(
        pool.query(
          `INSERT INTO rental_booking
       (id,business_id,vehicle_id,vehicle_key,actor_user_id,request_id,fingerprint,vehicle_version,
        vehicle_name,business_title,timezone,customer_id,customer_name,kind,status,starts_at,
        ends_at,price_minor,price_unit,total_minor)
       SELECT $2,business_id,vehicle_id,vehicle_key,actor_user_id,$3,fingerprint,vehicle_version,
        vehicle_name,business_title,timezone,customer_id,customer_name,kind,status,starts_at,
        ends_at,price_minor,price_unit,total_minor FROM rental_booking WHERE id=$1`,
          [winner.id, randomUUID(), randomUUID()],
        ),
        { code: "23P01", constraint: "rental_booking_no_overlap" },
      );
      const approved = (await decide(winner, owner, "approve")).data.entry;
      assert.equal(approved.status, "confirmed");
      const nextPickup = await readNextAppointment(
        pool,
        winnerActor.user.id,
        new Date(approved.startsAt),
      );
      assert.equal(nextPickup.id, approved.id);
      assert.equal(nextPickup.kind, "rental");
      assert.equal(nextPickup.status, "confirmed");
      assert.equal((await decide(winner, owner, "approve")).data.entry.version, approved.version);
      assert.equal((await request(first, loserActor, ask(first))).data.code, "RENTAL_OVERLAP");
      assert.equal(
        (await http(`archive/${agency.id}/${first.id}`, owner, { expectedVersion: first.version }))
          .data.code,
        "RENTAL_HAS_BOOKINGS",
      );
      const cancelled = (await decide(approved, winnerActor, "cancel")).data.entry;
      assert.equal(cancelled.status, "cancelled");
      assert.deepEqual((await http("mine?view=upcoming", winnerActor)).data.entries, []);
      assert.equal(
        (await http("mine?view=history", winnerActor)).data.entries[0].status,
        "cancelled",
      );
      const copies = await pool.query(
        `INSERT INTO rental_booking
         (id,business_id,vehicle_id,vehicle_key,actor_user_id,request_id,fingerprint,vehicle_version,
          vehicle_name,business_title,timezone,customer_id,customer_name,kind,status,starts_at,
          ends_at,price_minor,price_unit,total_minor)
         SELECT gen_random_uuid(),business_id,vehicle_id,vehicle_key,actor_user_id,gen_random_uuid(),fingerprint,vehicle_version,
          vehicle_name,business_title,timezone,customer_id,customer_name,kind,status,starts_at,
          ends_at,price_minor,price_unit,total_minor FROM rental_booking,generate_series(1,20) WHERE id=$1 RETURNING id`,
        [winner.id],
      );
      try {
        const firstPage = (await http("mine?view=history&page=1", winnerActor)).data;
        const nextPage = (await http("mine?view=history&page=2", winnerActor)).data;
        assert.deepEqual(
          [firstPage.entries.length, firstPage.hasMore, nextPage.entries.length, nextPage.hasMore],
          [20, true, 1, false],
        );
        assert.deepEqual(
          [...firstPage.entries, ...nextPage.entries].map((entry) => entry.id),
          [winner.id, ...copies.rows.map((row) => row.id)].sort().reverse(),
        );
      } finally {
        await pool.query("DELETE FROM rental_booking WHERE id=ANY($1::uuid[])", [
          copies.rows.map((row) => row.id),
        ]);
      }
      const freed = await request(first, loserActor, ask(first));
      assert.equal(freed.status, 201);
      assert.equal(
        (await decide(freed.data.entry, owner, "decline")).data.entry.status,
        "declined",
      );
      const ownerBlock = await http(`block/${agency.id}/${first.id}`, owner, ask(first));
      assert.equal(ownerBlock.status, 201);
      assert.equal(ownerBlock.data.entry.kind, "block");
      assert.equal((await request(first, customer, ask(first))).data.code, "RENTAL_OVERLAP");
      assert.equal(
        (await decide(ownerBlock.data.entry, owner, "cancel")).data.entry.status,
        "cancelled",
      );
      assert.equal((await http(calendarPath(publicPath, first))).data.entries.length, 1);
    },
  );

  await t.test(
    "disabling a car preserves its calendar, occupied rentals cannot be cancelled after pickup, and free capacity respects archives",
    async () => {
      const pending = (await request(first, customer, ask(first, at(16), at(18)))).data.entry;
      const holding = (await http(calendarPath(ownerPath, second), owner)).data.entries[0];
      const confirmed = (await decide(holding, owner, "approve")).data.entry;
      const update = await http(ownerPath, owner, {
        ...secondFields,
        expectedVersion: second.version,
        enabled: false,
      });
      assert.equal(update.status, 200);
      assert.deepEqual(
        (await http(publicPath)).data.vehicles.map((v) => v.id),
        [first.id, third.id],
      );
      assert.equal((await http(availabilityPath(publicPath, second))).status, 404);
      assert.deepEqual((await http(availabilityPath(ownerPath, second), owner)).data, {
        available: false,
      });
      assert.equal(
        (await request(second, other, ask(second, at(19), at(20)))).data.code,
        "RENTAL_NOT_AVAILABLE",
      );
      assert.equal(
        (await http(ownerPath, owner, carFields("Novi automobil"))).data.code,
        "RENTAL_LIMIT",
      );
      assert.equal(
        (await http(calendarPath(ownerPath, second), owner)).data.entries[0].id,
        holding.id,
      );
      const initialClock = clock;
      try {
        clock = Date.parse(at(16));
        assert.equal(
          (await decide(pending, owner, "approve")).data.code,
          "RENTAL_INVALID_TRANSITION",
        );
        for (const actor of [loserActor, owner]) {
          assert.equal(
            (await decide(confirmed, actor, "cancel")).data.code,
            "RENTAL_INVALID_TRANSITION",
          );
        }
      } finally {
        clock = initialClock;
      }
      assert.equal((await decide(confirmed, loserActor, "cancel")).data.entry.status, "cancelled");
      assert.equal(
        (
          await http(`archive/${agency.id}/${second.id}`, owner, {
            expectedVersion: update.data.vehicle.version,
          })
        ).status,
        200,
      );
      assert.equal((await http(ownerPath, owner, carFields("Zamjensko vozilo"))).status, 200);
      assert.equal((await http(ownerPath, owner)).data.vehicles.length, 3);
    },
  );
  await t.test(
    "body, doors and extras come from the fixed lists; a client without them keeps them",
    async () => {
      const stored = (await http(ownerPath, owner)).data.vehicles.find((v) => v.id === first.id);
      assert.equal(stored.body, null);
      assert.equal(stored.doors, null);
      assert.deepEqual(stored.extras, []);
      const {
        businessId: _business,
        version,
        photoSlot: _photo,
        body: _body,
        doors: _doors,
        extras: _extras,
        ...rest
      } = stored;
      const input = { ...rest, expectedVersion: version };
      for (const wrong of [
        { body: "limuzina" },
        { doors: 6 },
        { doors: 1 },
        { extras: ["sauna"] },
        { extras: ["gps", "gps"] },
        { extras: "gps" },
      ]) {
        const refused = await http(ownerPath, owner, { ...input, ...wrong });
        assert.equal(refused.status, 400, JSON.stringify(wrong));
        assert.equal(refused.data.code, "INVALID_RENTAL_INPUT");
      }
      const chosen = await http(ownerPath, owner, {
        ...input,
        body: "suv",
        doors: 5,
        extras: ["neograniceni_km", "klima"],
      });
      assert.equal(chosen.status, 200, JSON.stringify(chosen.data));
      assert.equal(chosen.data.vehicle.body, "suv");
      assert.equal(chosen.data.vehicle.doors, 5);
      // Stored in the list's own order, whatever order they were sent in.
      assert.deepEqual(chosen.data.vehicle.extras, ["klima", "neograniceni_km"]);
      // An older client sends none of them and changes only the price: the choices stay.
      const older = await http(ownerPath, owner, {
        ...input,
        expectedVersion: chosen.data.vehicle.version,
        priceMinor: input.priceMinor + 100,
      });
      assert.equal(older.status, 200, JSON.stringify(older.data));
      assert.equal(older.data.vehicle.body, "suv");
      assert.equal(older.data.vehicle.doors, 5);
      assert.deepEqual(older.data.vehicle.extras, ["klima", "neograniceni_km"]);
      const shown = (await http(publicPath)).data.vehicles.find((v) => v.id === first.id);
      assert.deepEqual(
        [shown.body, shown.doors, shown.extras],
        ["suv", 5, ["klima", "neograniceni_km"]],
      );
      // Null clears what was chosen.
      const cleared = await http(ownerPath, owner, {
        ...input,
        expectedVersion: older.data.vehicle.version,
        priceMinor: input.priceMinor + 100,
        body: null,
        doors: null,
        extras: [],
      });
      assert.deepEqual(
        [cleared.data.vehicle.body, cleared.data.vehicle.doors, cleared.data.vehicle.extras],
        [null, null, []],
      );
      first = cleared.data.vehicle;
      // The database holds the same lists.
      for (const sql of [
        "UPDATE rental_vehicle SET body='limuzina' WHERE id=$1",
        "UPDATE rental_vehicle SET doors=7 WHERE id=$1",
        "UPDATE rental_vehicle SET extras='{sauna}' WHERE id=$1",
      ])
        await assert.rejects(pool.query(sql, [first.id]), { code: "23514" });
    },
  );
  await t.test(
    "a vehicle shows up to eight photos; an older client changes only the first",
    async () => {
      await pool.query(
        `INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version)
      SELECT $1,'gallery',slot,decode('aabbcc','hex'),'image/webp',20,10,(SELECT version FROM directory_business WHERE id=$1) FROM generate_series(1,3) slot
      ON CONFLICT DO NOTHING`,
        [agency.id],
      );
      const {
        businessId: _business,
        version,
        photoSlot: _photo,
        photoSlots: _photos,
        ...rest
      } = first;
      const input = { ...rest, expectedVersion: version };
      for (const wrong of [[1, 1], [9], [1, 2, 3, 4, 5, 6, 7, 8, 1], "1", [7]]) {
        const refused = await http(ownerPath, owner, { ...input, photoSlots: wrong });
        assert.equal(refused.status, 400, JSON.stringify(wrong));
      }
      const three = await http(ownerPath, owner, { ...input, photoSlots: [2, 1, 3] });
      assert.equal(three.status, 200, JSON.stringify(three.data));
      assert.deepEqual(
        [three.data.vehicle.photoSlot, three.data.vehicle.photoSlots],
        [2, [2, 1, 3]],
      );
      const older = await http(ownerPath, owner, {
        ...input,
        expectedVersion: three.data.vehicle.version,
        photoSlot: 3,
      });
      assert.deepEqual([older.data.vehicle.photoSlot, older.data.vehicle.photoSlots], [3, [3, 1]]);
      const shown = (await http(publicPath)).data.vehicles.find((v) => v.id === first.id);
      assert.deepEqual(shown.photoSlots, [3, 1]);
      const none = await http(ownerPath, owner, {
        ...input,
        expectedVersion: older.data.vehicle.version,
        photoSlot: null,
      });
      assert.deepEqual([none.data.vehicle.photoSlot, none.data.vehicle.photoSlots], [null, []]);
      first = none.data.vehicle;
      await assert.rejects(
        pool.query("UPDATE rental_vehicle SET photo_slots='{2}' WHERE id=$1", [first.id]),
        { code: "23514" },
      );
    },
  );
  await t.test("chosen add-ons are kept on the request and added to its total", async () => {
    // Whoever lost the race for the first car still has two requests waiting here, and at most
    // five may wait; without this the outcome depended on who had won it.
    await pool.query(
      "UPDATE rental_booking SET status='declined' WHERE customer_id=$1 AND status='requested'",
      [customer.user.id],
    );
    const seat = randomUUID();
    await pool.query(
      `INSERT INTO business_offer_item(id,business_id,kind,name,description,price_minor,price_unit,applies_to)
       VALUES ($1,$2,'addon','Dječija sjedalica','Sjedalica za djecu od 9 do 18 kg.',500,'hour',ARRAY[$3]::uuid[])`,
      [seat, agency.id, first.id],
    );
    const plain = await request(first, customer, ask(first, at(30, 15), at(32, 45)));
    assert.equal(plain.status, 201, JSON.stringify(plain.data));
    assert.deepEqual(plain.data.entry.addons, []);
    const withSeat = await request(first, customer, {
      ...ask(first, at(40, 15), at(42, 45)),
      addons: [seat],
    });
    assert.equal(withSeat.status, 201, JSON.stringify(withSeat.data));
    const [kept] = withSeat.data.entry.addons;
    // 2 h 30 min at a price per hour counts three started hours.
    assert.deepEqual(
      [kept.id, kept.name, kept.quantity, kept.totalMinor],
      [seat, "Dječija sjedalica", 3, 1500],
    );
    assert.equal(withSeat.data.entry.totalMinor - plain.data.entry.totalMinor, 1500);
    assert.equal(kept.count, 1);
    // "2 sjedalice": the count multiplies beside the hours; the two forms are never mixed.
    const counted = { ...ask(first, at(60, 15), at(62, 45)), addons: [{ id: seat, count: 2 }] };
    const twoSeats = await request(first, customer, counted);
    assert.equal(twoSeats.status, 201, JSON.stringify(twoSeats.data));
    assert.deepEqual(
      twoSeats.data.entry.addons.map((a) => [a.quantity, a.count, a.totalMinor]),
      [[3, 2, 3000]],
    );
    assert.equal(twoSeats.data.entry.totalMinor - plain.data.entry.totalMinor, 3000);
    assert.equal((await request(first, customer, counted)).data.entry.id, twoSeats.data.entry.id);
    for (const wrong of [
      [seat, { id: seat, count: 1 }],
      [{ id: seat, count: 0 }],
      [{ id: seat, count: 10 }],
      [{ id: seat }],
    ]) {
      const refused = await request(first, customer, {
        ...ask(first, at(50, 15), at(52, 45)),
        addons: wrong,
      });
      assert.equal(refused.status, 400, JSON.stringify(wrong));
    }
    // Every row carries the vehicle's first photo as it is now, also when it has none.
    const shownFirst = (await http(ownerPath, owner)).data.vehicles.find((v) => v.id === first.id);
    assert.equal(twoSeats.data.entry.photoSlot, shownFirst.photoSlots[0] ?? null);
    assert.ok("photoSlot" in plain.data.entry);
    for (const wrong of [[randomUUID()], [seat, seat], "x"]) {
      const refused = await request(first, customer, {
        ...ask(first, at(50, 15), at(52, 45)),
        addons: wrong,
      });
      assert.ok([400, 409].includes(refused.status), JSON.stringify(wrong));
    }
    await pool.query("UPDATE business_offer_item SET enabled=false WHERE id=$1", [seat]);
    const off = await request(first, customer, {
      ...ask(first, at(50, 15), at(52, 45)),
      addons: [seat],
    });
    assert.equal(off.data.code, "ADDON_UNAVAILABLE");
    await pool.query("DELETE FROM business_offer_item WHERE id=$1", [seat]);
    // The request keeps its own copy after the add-on is gone.
    const mine = (await http("mine", customer)).data.entries.find(
      (e) => e.id === withSeat.data.entry.id,
    );
    if (mine?.addons) assert.equal(mine.addons[0].totalMinor, 1500);
    // "Ranije": declined and cancelled requests leave "upcoming" for the history, newest first.
    const refusedOne = (await request(first, customer, ask(first, at(70, 15), at(72, 45)))).data
      .entry;
    assert.equal((await decide(refusedOne, owner, "decline")).data.entry.status, "declined");
    let owned = (await http(ownerPath, owner)).data;
    const ids = (list) => list.map((e) => e.id);
    assert.ok(ids(owned.upcoming).includes(twoSeats.data.entry.id));
    assert.ok(!ids(owned.history).includes(twoSeats.data.entry.id));
    assert.ok(ids(owned.history).includes(refusedOne.id));
    for (const entry of [plain.data.entry, withSeat.data.entry, twoSeats.data.entry])
      assert.equal((await decide(entry, customer, "cancel")).status, 200);
    owned = (await http(ownerPath, owner)).data;
    assert.deepEqual(ids(owned.history).slice(0, 4), [
      refusedOne.id,
      twoSeats.data.entry.id,
      withSeat.data.entry.id,
      plain.data.entry.id,
    ]);
    assert.ok(owned.history.length <= 50);
    assert.ok(owned.history.every((e) => e.kind === "customer" && "photoSlot" in e));
    assert.ok(owned.history.every((e) => e.status !== "requested" && e.status !== "confirmed"));
    assert.equal(owned.history.find((e) => e.id === twoSeats.data.entry.id).addons[0].count, 2);
    const mineNow = (await http("mine", customer)).data.entries.find(
      (e) => e.id === twoSeats.data.entry.id,
    );
    assert.ok(mineNow && "photoSlot" in mineNow);
  });
  await t.test("a rental request rings the owner's bell and mails the owner", async () => {
    const sent = await request(first, customer, ask(first, at(60, 15), at(62, 45)));
    assert.equal(sent.status, 201, JSON.stringify(sent.data));
    const bell = await pool.query(
      "SELECT recipient_id,action,owner_side FROM account_activity WHERE kind='rental' AND subject_id=$1",
      [sent.data.entry.id],
    );
    assert.deepEqual(bell.rows, [
      { recipient_id: owner.user.id, action: "request", owner_side: true },
    ]);
    const mails = [];
    const result = await sendBookingMail(
      pool,
      baseURL,
      async (message) => {
        mails.push(message);
      },
      { category: "rental", bookingId: sent.data.entry.id, version: 1, previousStatus: null },
      false,
    );
    assert.equal(result, "sent");
    assert.deepEqual(
      mails.map((message) => [message.to, message.event]),
      [[owner.user.email, "owner-requested"]],
    );
    assert.equal((await decide(sent.data.entry, customer, "cancel")).status, 200);
  });
  await t.test(
    "a revoked session or a listing returned to draft cannot create a rental",
    async () => {
      await auth.api.signOut({ headers: other.headers });
      assert.equal((await http("mine", other)).status, 401);
      assert.equal((await request(first, other, ask(first, at(20), at(21)))).status, 401);
      const historical = (await http("mine", customer)).data.entries.map((e) => e.id);
      assert.ok(historical.length);
      await directory.moderate(operator.headers, agency.id, {
        expectedVersion: agency.version,
        status: "draft",
        reason: "Provjera vlasničkih podataka.",
      });
      assert.equal((await http(publicPath)).status, 404);
      assert.equal((await http(calendarPath(publicPath, first))).status, 404);
      assert.equal((await http(availabilityPath(publicPath, first))).status, 404);
      assert.equal((await request(first, customer, ask(first, at(20), at(21)))).status, 404);
      assert.deepEqual(
        (await http("mine", customer)).data.entries.map((e) => e.id),
        historical,
      );
      assert.ok((await http(calendarPath(ownerPath, first), owner)).data.entries.length);
    },
  );
}
