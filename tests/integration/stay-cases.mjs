import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createAccountExportService } from "../../src/server/account-export.ts";
import { readCustomerAppointment } from "../../src/server/customer-appointment.ts";
import { readNextAppointment } from "../../src/server/customer-next-appointment.ts";
import { createStayService } from "../../src/server/stays/service.ts";
import { createStayHttpHandler } from "../../src/server/stays-http.ts";
import { holdPackage as holdPackageFixture } from "./package-fixture.mjs";

export async function testAccommodation(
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
    name: "Smještaj za probu",
    slug: "smjestaj-za-probu",
    parentId: null,
    accommodation: true,
  });
  const category = await directory.createCategory(operator.headers, {
    name: "Mali hoteli",
    slug: "mali-hoteli-za-probu",
    parentId: parent.id,
  });
  assert.equal(category.accommodation, true);
  let business = await directory.create(
    owner.headers,
    {
      title: "Pansion za probu",
      categoryId: parent.id,
      subcategoryId: category.id,
      description: "Izolirana proba smještaja.",
      contactEmail: "pansion@booking-fixture.invalid",
      contactPhone: "+38761123456",
      websiteUrl: null,
      addressLine: "Testna ulica 6",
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
  business = await directory.moderate(operator.headers, business.id, {
    expectedVersion: business.version,
    status: "published",
  });
  await pool.query(
    `INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version)
    SELECT $1,'gallery',slot,decode('aabbcc','hex'),'image/webp',20,10,$2 FROM generate_series(1,3) slot`,
    [business.id, business.version],
  );
  const now = new Date();
  const year = now.getUTCFullYear() + 1;
  let clock = new Date(Date.UTC(year, 2, 22, 12));
  const service = createStayService({ auth, pool, now: () => new Date(clock) });
  const handler = createStayHttpHandler(service, baseURL);
  const publicPath = `public/${business.id}`;
  const ownerPath = `owner/${business.id}`;
  async function http(path, actor, body) {
    const headers = new Headers(actor?.headers);
    headers.set("origin", baseURL);
    if (actor) headers.set("X-AhiBizz-Account-ID", actor.user.id);
    if (body !== undefined) headers.set("content-type", "application/json");
    const res = await handler(
      new Request(new URL(`/api/stays/${path}`, baseURL), {
        method: body === undefined ? "GET" : "POST",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    assert.equal(res.headers.get("cache-control"), "no-store");
    return { status: res.status, data: await res.json() };
  }
  async function concurrent(actions) {
    const barrier = await pool.connect();
    let attempts;
    try {
      await barrier.query("BEGIN");
      await barrier.query("SELECT id FROM directory_business WHERE id=$1 FOR UPDATE", [
        business.id,
      ]);
      attempts = Promise.all(actions.map((action) => action()));
      await waitForTwoWriters();
    } finally {
      try {
        await barrier.query("ROLLBACK");
      } finally {
        barrier.release();
      }
      if (attempts) await attempts;
    }
    return attempts;
  }
  const fields = (name, type, photoSlots) => ({
    id: randomUUID(),
    expectedVersion: 0,
    name,
    type,
    photoSlots,
    beds: type === "room" ? 2 : 4,
    description: null,
    priceMinor: type === "room" ? 7550 : 10500,
    enabled: true,
  });
  // The nights alone: what an owner sends to close a period, and what a request lacked before guests were counted.
  const nights = (unit, checkIn, checkOut) => ({
    checkIn,
    checkOut,
    expectedUnitVersion: unit.version,
    requestId: randomUUID(),
  });
  // A guest's request also says who comes.
  const ask = (unit, checkIn, checkOut, guests = { adults: 2, children: 0 }) => ({
    ...nights(unit, checkIn, checkOut),
    ...guests,
  });
  const request = (unit, actor, body) => http(`request/${business.id}/${unit.id}`, actor, body);
  const decision = (entry, actor, action) =>
    http(`decide/${business.id}/${entry.id}`, actor, { expectedVersion: entry.version, action });
  const interval = (forOwner, unit, from, to, kind = "calendar") =>
    `${forOwner ? ownerPath : publicPath}/${unit.id}/${kind}?${new URLSearchParams({ from, to })}`;
  // These two nights cover the spring change in Europe/Sarajevo, irrespective of year.
  const lastSunday = new Date(Date.UTC(year, 2, 31));
  lastSunday.setUTCDate(31 - lastSunday.getUTCDay());
  const day = (offset) =>
    new Date(lastSunday.getTime() + offset * 86400000).toISOString().slice(0, 10);
  const arrival = day(-1),
    departure = day(1);
  let room, apartment, winning, winner, competitor, roomData, apartmentData;
  await t.test(
    "a lodging owner can assign gallery photos and units by package; a racing extra unit is rejected",
    async () => {
      assert.equal((await http(ownerPath)).status, 401);
      assert.equal((await http(ownerPath, customer)).status, 403);
      assert.equal((await http(`public/${unrelatedBusiness}`)).data.eligible, false);
      assert.equal((await http(ownerPath, owner)).data.eligible, true);
      roomData = fields("Soba s balkonom", "room", [2, 1]);
      assert.equal((await http(ownerPath, owner, { ...roomData, photoSlots: [7] })).status, 400);
      assert.equal((await http(ownerPath, owner, { ...roomData, beds: 0 })).status, 400);
      const saved = await http(ownerPath, owner, roomData);
      assert.equal(saved.status, 200, JSON.stringify(saved.data));
      room = saved.data.unit;
      assert.equal(room.beds, 2);
      assert.equal((await http(ownerPath, owner, roomData)).data.unit.id, room.id);
      // Basic lists one unit per business.
      assert.deepEqual((await http(ownerPath, owner)).data.allowance, {
        package: "basic",
        limit: 1,
      });
      assert.equal((await http(publicPath)).data.allowance, undefined);
      assert.equal(
        (await http(ownerPath, owner, fields("Druga soba", "room", []))).data.code,
        "STAY_LIMIT",
      );
      // Startup lists three; the last free place goes to one of two concurrent additions.
      await holdPackageFixture(pool, owner, "startup", operator);
      assert.deepEqual((await http(ownerPath, owner)).data.allowance, {
        package: "startup",
        limit: 3,
      });
      const quiet = await http(ownerPath, owner, fields("Soba u dvorištu", "room", []));
      assert.equal(quiet.status, 200, JSON.stringify(quiet.data));
      const candidates = [
        fields("Apartman istok", "apartment", [3]),
        fields("Apartman zapad", "apartment", [3]),
      ];
      const results = await concurrent(
        candidates.map((input) => () => http(ownerPath, owner, input)),
      );
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      const index = results.findIndex((r) => r.status === 200);
      apartment = results[index].data.unit;
      apartmentData = candidates[index];
      assert.equal(apartment.beds, 4);
      assert.equal(results[1 - index].data.code, "STAY_LIMIT");
      // Back on Basic the business keeps its three units but cannot add one.
      await holdPackageFixture(pool, owner, "basic", operator);
      assert.equal(
        (await http(ownerPath, owner, fields("Četvrta soba", "room", []))).data.code,
        "STAY_LIMIT",
      );
      await holdPackageFixture(pool, owner, "startup", operator);
      const inventory = (await http(publicPath)).data.units;
      assert.equal(inventory.length, 3);
      assert.deepEqual(inventory.find((u) => u.id === room.id).photoSlots, [2, 1]);
      assert.deepEqual(inventory.find((u) => u.id === apartment.id).photoSlots, [3]);
    },
  );
  await t.test(
    "two guests racing for the same nights produce one hold, a private owner entry, and a two-night quote across DST",
    async () => {
      const guests = [customer, other];
      const inputs = guests.map(() => ask(room, arrival, departure));
      assert.equal((await request(room, undefined, inputs[0])).status, 401);
      assert.equal((await request(room, owner, inputs[0])).status, 403);
      assert.equal((await request(room, customer, ask(room, departure, departure))).status, 400);
      assert.equal((await request(room, customer, ask(room, departure, arrival))).status, 400);
      const results = await concurrent(
        guests.map((guest, i) => () => request(room, guest, inputs[i])),
      );
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results));
      const i = results.findIndex((r) => r.status === 201);
      winner = guests[i];
      competitor = guests[1 - i];
      winning = results[i].data.entry;
      assert.equal(results[1 - i].data.code, "STAY_OVERLAP");
      assert.equal(winning.totalMinor, 15100);
      assert.equal(winning.status, "requested");
      const onArrival = await readNextAppointment(
        pool,
        winner.user.id,
        new Date(`${arrival}T12:00:00+02:00`),
      );
      assert.equal(onArrival.id, winning.id);
      assert.equal(onArrival.startsAt, arrival);
      assert.equal(onArrival.endsAt, departure);
      assert.equal(onArrival.kind, "stay");
      // The stay's own screen: read for the guest who asked, and for nobody else.
      const detail = await readCustomerAppointment(pool, winner.user.id, "stay", winning.id);
      assert.equal(detail.id, winning.id);
      assert.equal(detail.kind, "stay");
      assert.equal(detail.status, "requested");
      assert.equal(detail.version, winning.version);
      assert.equal(detail.name, winning.unitName);
      assert.equal(detail.startsAt, arrival);
      assert.equal(detail.endsAt, departure);
      assert.equal(detail.amountMinor, 15100);
      assert.equal(
        await readCustomerAppointment(pool, competitor.user.id, "stay", winning.id),
        null,
      );
      assert.equal(await readCustomerAppointment(pool, winner.user.id, "rental", winning.id), null);
      assert.equal((await request(room, winner, inputs[i])).data.entry.id, winning.id);
      assert.equal(
        (await request(room, winner, { ...inputs[i], checkOut: day(2) })).data.code,
        "REQUEST_CONFLICT",
      );
      assert.deepEqual((await http(interval(false, room, day(-4), day(3)))).data.entries, [
        { checkIn: arrival, checkOut: departure },
      ]);
      assert.deepEqual((await http(interval(false, room, day(0), day(2)))).data.entries, [
        { checkIn: day(0), checkOut: departure },
      ]);
      assert.equal((await http(interval(true, room, day(-4), day(3)), competitor)).status, 403);
      assert.equal(
        (await http(interval(true, room, day(-4), day(3)), owner)).data.entries[0].customerName,
        winner.user.name,
      );
      assert.equal((await http("mine", winner)).data.entries[0].id, winning.id);
      assert.equal(
        (await http("mine?view=upcoming&page=1", winner)).data.entries[0].id,
        winning.id,
      );
      assert.deepEqual((await http("mine?view=history&page=1", winner)).data.entries, []);
      const beforeBoundary = clock;
      try {
        // The checkout follows Sarajevo's spring transition. Midnight locally is 22:00 UTC.
        const midnight = Date.parse(`${departure}T00:00:00+02:00`);
        clock = new Date(midnight - 1);
        assert.equal((await http("mine?view=upcoming", winner)).data.entries[0].id, winning.id);
        clock = new Date(midnight);
        assert.deepEqual((await http("mine?view=upcoming", winner)).data.entries, []);
        assert.equal((await http("mine?view=history", winner)).data.entries[0].id, winning.id);
      } finally {
        clock = beforeBoundary;
      }
      assert.equal((await decision(winning, winner, "approve")).status, 403);
      assert.equal((await decision(winning, competitor, "cancel")).status, 404);
    },
  );
  await t.test(
    "parallel units and same-day turnover work, including rejection of a partial overlap by the database",
    async () => {
      const overlapping = await request(room, competitor, ask(room, day(0), day(2)));
      assert.equal(overlapping.data.code, "STAY_OVERLAP");
      const [sameNights, turnover] = await Promise.all([
        request(apartment, competitor, ask(apartment, arrival, departure)),
        request(room, competitor, ask(room, departure, day(3))),
      ]);
      assert.deepEqual([sameNights.status, turnover.status], [201, 201]);
      assert.equal(sameNights.data.entry.totalMinor, 21000);
      assert.equal(turnover.data.entry.totalMinor, 15100);
      await assert.rejects(
        pool.query("UPDATE stay_booking SET check_in=$2, check_out=$3 WHERE id=$1", [
          turnover.data.entry.id,
          day(0),
          day(2),
        ]),
        { code: "23P01" },
      );
      assert.equal(
        (await decision(sameNights.data.entry, owner, "decline")).data.entry.status,
        "declined",
      );
      const confirmed = (await decision(winning, owner, "approve")).data.entry;
      assert.equal(confirmed.status, "confirmed");
      assert.equal(
        (await http("mine", winner)).data.entries.find((e) => e.id === winning.id).status,
        "confirmed",
      );
      assert.equal((await decision(confirmed, winner, "cancel")).data.entry.status, "cancelled");
      assert.deepEqual((await http("mine?view=upcoming", winner)).data.entries, []);
      assert.equal((await http("mine?view=history", winner)).data.entries[0].status, "cancelled");
      const released = await request(room, competitor, ask(room, arrival, departure));
      assert.equal(released.status, 201);
      assert.equal(
        (await decision(released.data.entry, owner, "decline")).data.entry.status,
        "declined",
      );
      assert.equal(
        (await decision(turnover.data.entry, competitor, "cancel")).data.entry.status,
        "cancelled",
      );
    },
  );
  await t.test(
    "a request says who comes within the unit's own limit, and keeps the business's rule of cancelling as it stood",
    async () => {
      const rulesPath = `rules/${business.id}`;
      // Who comes is asked of every guest, checked by the server, and refused on an owner's block.
      for (const guests of [
        {},
        { adults: 2 },
        { children: 1 },
        { adults: 0, children: 0 },
        { adults: 1, children: -1 },
        { adults: 1.5, children: 0 },
        { adults: "2", children: 0 },
        { adults: 99, children: 1 },
      ]) {
        const refused = await request(room, customer, {
          ...nights(room, arrival, departure),
          ...guests,
        });
        assert.equal(refused.status, 400, JSON.stringify(guests));
        assert.equal(refused.data.code, "INVALID_STAY_INPUT", JSON.stringify(guests));
      }
      assert.equal(
        (await http(`block/${business.id}/${room.id}`, owner, ask(room, arrival, departure)))
          .status,
        400,
      );
      // The unit's own limit is optional, kept by a form that does not send it, and public.
      assert.equal(room.maxGuests, null);
      for (const maxGuests of [0, 100, 2.5, "3"])
        assert.equal(
          (await http(ownerPath, owner, { ...roomData, expectedVersion: room.version, maxGuests }))
            .status,
          400,
          String(maxGuests),
        );
      room = (
        await http(ownerPath, owner, { ...roomData, expectedVersion: room.version, maxGuests: 3 })
      ).data.unit;
      assert.equal(room.maxGuests, 3);
      room = (await http(ownerPath, owner, { ...roomData, expectedVersion: room.version })).data
        .unit;
      assert.equal(room.maxGuests, 3);
      assert.equal((await http(publicPath)).data.units.find((u) => u.id === room.id).maxGuests, 3);
      const tooMany = await request(
        room,
        customer,
        ask(room, arrival, departure, { adults: 2, children: 2 }),
      );
      assert.equal(tooMany.status, 400);
      assert.equal(tooMany.data.code, "STAY_GUEST_LIMIT");

      // The rules are the owner's: nobody else writes them, and nothing half-said is kept.
      assert.equal((await http(publicPath)).data.rules, null);
      const cancellation = {
        part: "cancellation",
        expectedVersion: 0,
        cancelDays: 3,
        cancelNote: "Javi nam se porukom.",
      };
      assert.equal((await http(rulesPath, undefined, cancellation)).status, 401);
      assert.equal((await http(rulesPath, customer, cancellation)).status, 403);
      assert.equal(
        (await http(`rules/${unrelatedBusiness}`, owner, cancellation)).status >= 400,
        true,
      );
      for (const bad of [
        { ...cancellation, cancelDays: 2 },
        { ...cancellation, cancelDays: null },
        { ...cancellation, cancelNote: "x".repeat(301) },
        { ...cancellation, smoking: "allowed" },
        { part: "house", expectedVersion: 0, quietFrom: "22:00" },
        { part: "house", expectedVersion: 0, quietFrom: "22:00", quietUntil: "22:00" },
        { part: "house", expectedVersion: 0, checkInFrom: "25:00" },
        { part: "house", expectedVersion: 0, smoking: "sometimes" },
        { part: "house", expectedVersion: 0, extraRules: "x".repeat(1001) },
        { part: "other", expectedVersion: 0 },
      ]) {
        const refused = await http(rulesPath, owner, bad);
        assert.equal(refused.status, 400, JSON.stringify(bad));
        assert.equal(refused.data.code, "INVALID_STAY_INPUT", JSON.stringify(bad));
      }
      assert.equal((await http(publicPath)).data.rules, null);
      let rules = (await http(rulesPath, owner, cancellation)).data.rules;
      assert.equal(rules.version, 1);
      assert.deepEqual([rules.cancelDays, rules.cancelNote], [3, "Javi nam se porukom."]);
      assert.equal(rules.checkInFrom, null);
      // The same form sent again after a lost answer changes nothing; a different one is stale.
      assert.equal((await http(rulesPath, owner, cancellation)).data.rules.version, 1);
      assert.equal(
        (await http(rulesPath, owner, { ...cancellation, cancelDays: 7 })).data.code,
        "VERSION_CONFLICT",
      );
      const house = {
        part: "house",
        expectedVersion: 1,
        checkInFrom: "14:00",
        checkOutUntil: "10:00",
        smoking: "outside",
        pets: "ask",
        gatherings: "forbidden",
        quietFrom: "22:00",
        quietUntil: "07:00",
        extraRules: "Obuća ostaje u hodniku.\nKljuč se vraća na recepciju.",
      };
      rules = (await http(rulesPath, owner, house)).data.rules;
      const { part: _part, expectedVersion: _expected, ...houseRules } = house;
      assert.deepEqual(rules, {
        version: 2,
        cancelDays: 3,
        cancelNote: "Javi nam se porukom.",
        ...houseRules,
      });
      assert.deepEqual((await http(publicPath)).data.rules, rules);
      assert.deepEqual((await http(ownerPath, owner)).data.rules, rules);

      // A guest who read older rules reads them again; the request then keeps the rule it was sent under.
      const stale = await request(room, customer, {
        ...ask(room, arrival, departure, { adults: 2, children: 1 }),
        expectedRulesVersion: 1,
      });
      assert.equal(stale.status, 409);
      assert.equal(stale.data.code, "STAY_RULES_VERSION_CONFLICT");
      const input = {
        ...ask(room, arrival, departure, { adults: 2, children: 1 }),
        expectedRulesVersion: 2,
      };
      const sent = await request(room, customer, input);
      assert.equal(sent.status, 201, JSON.stringify(sent.data));
      const entry = sent.data.entry;
      const told = (e) => [e.adults, e.children, e.cancelDays, e.cancelNote];
      assert.deepEqual(told(entry), [2, 1, 3, "Javi nam se porukom."]);
      assert.equal(
        (await request(room, customer, { ...input, children: 0 })).data.code,
        "REQUEST_CONFLICT",
      );
      rules = (
        await http(rulesPath, owner, {
          part: "cancellation",
          expectedVersion: 2,
          cancelDays: null,
          cancelNote: null,
        })
      ).data.rules;
      assert.deepEqual([rules.version, rules.cancelDays, rules.cancelNote], [3, null, null]);
      assert.equal(rules.smoking, "outside");
      // The same request sent again is still the same request, whatever the rules say now.
      assert.equal((await request(room, customer, input)).data.entry.id, entry.id);
      assert.deepEqual(
        told((await http("mine", customer)).data.entries.find((e) => e.id === entry.id)),
        [2, 1, 3, "Javi nam se porukom."],
      );
      const forOwner = (await http(interval(true, room, day(-4), day(3)), owner)).data.entries.find(
        (e) => e.id === entry.id,
      );
      assert.deepEqual([forOwner.adults, forOwner.children], [2, 1]);
      // The public calendar still says only which nights are taken.
      assert.deepEqual((await http(interval(false, room, day(-4), day(3)))).data.entries, [
        { checkIn: arrival, checkOut: departure },
      ]);
      const detail = await readCustomerAppointment(pool, customer.user.id, "stay", entry.id);
      assert.deepEqual(detail.guests, { adults: 2, children: 1 });
      assert.deepEqual(detail.cancelRule, { days: 3, note: "Javi nam se porukom." });

      // Each side takes its own along: the owner her rules, the guest who came and under which rule.
      const exporter = createAccountExportService(auth, pool);
      const hers = (await exporter.export(owner.headers, ["businesses"])).businesses.find(
        (b) => b.id === business.id,
      );
      assert.deepEqual(hers.stayRules, { cancelDays: null, cancelNote: null, ...houseRules });
      const his = (await exporter.export(customer.headers, ["bookings"])).bookings.stays.find(
        (stay) => stay.checkIn === arrival && stay.children === 1,
      );
      assert.deepEqual(
        [his.unit, his.adults, his.cancelRuleDays, his.cancelRuleNote],
        [room.name, 2, 3, "Javi nam se porukom."],
      );

      // With no rule of cancelling standing, a request carries none.
      const plain = await request(apartment, other, {
        ...ask(apartment, arrival, departure, { adults: 1, children: 0 }),
        expectedRulesVersion: 3,
      });
      assert.equal(plain.status, 201, JSON.stringify(plain.data));
      assert.deepEqual(told(plain.data.entry), [1, 0, null, null]);
      const plainDetail = await readCustomerAppointment(
        pool,
        other.user.id,
        "stay",
        plain.data.entry.id,
      );
      assert.deepEqual(plainDetail.guests, { adults: 1, children: 0 });
      assert.equal(plainDetail.cancelRule, null);

      // The database holds the same bounds, and a request from before the count reads without it.
      await assert.rejects(pool.query("UPDATE stay_booking SET adults=0 WHERE id=$1", [entry.id]), {
        code: "23514",
      });
      await assert.rejects(
        pool.query("UPDATE stay_booking SET children=NULL WHERE id=$1", [entry.id]),
        { code: "23514" },
      );
      await assert.rejects(
        pool.query("UPDATE stay_booking SET cancel_days=2 WHERE id=$1", [entry.id]),
        { code: "23514" },
      );
      // A note never stands on a request without the rule it explains.
      await assert.rejects(
        pool.query("UPDATE stay_booking SET cancel_days=NULL WHERE id=$1", [entry.id]),
        { code: "23514" },
      );
      await pool.query("UPDATE stay_booking SET adults=NULL, children=NULL WHERE id=$1", [
        plain.data.entry.id,
      ]);
      assert.equal(
        (await readCustomerAppointment(pool, other.user.id, "stay", plain.data.entry.id)).guests,
        null,
      );
      assert.deepEqual(
        told((await http("mine", other)).data.entries.find((e) => e.id === plain.data.entry.id)),
        [null, null, null, null],
      );

      // Cancelling works as before, whatever the business's rule says; the rule stays on the record.
      const cancelled = (await decision(entry, customer, "cancel")).data.entry;
      assert.equal(cancelled.status, "cancelled");
      assert.deepEqual(told(cancelled), [2, 1, 3, "Javi nam se porukom."]);
      assert.equal(
        (await decision(plain.data.entry, other, "cancel")).data.entry.status,
        "cancelled",
      );
    },
  );
  await t.test(
    "owner blocks affect only that unit, and stale prices never become an unintended booking",
    async () => {
      const blocked = await http(
        `block/${business.id}/${room.id}`,
        owner,
        nights(room, arrival, departure),
      );
      assert.equal(blocked.status, 201);
      assert.deepEqual([blocked.data.entry.adults, blocked.data.entry.children], [null, null]);
      assert.equal(blocked.data.entry.kind, "block");
      assert.deepEqual(
        (await http(interval(false, room, arrival, departure, "availability"))).data,
        { available: false },
      );
      assert.deepEqual(
        (await http(interval(false, apartment, arrival, departure, "availability"))).data,
        { available: true },
      );
      assert.deepEqual(
        (await http(interval(false, room, departure, day(2), "availability"))).data,
        { available: true },
      );
      assert.equal(
        (await request(room, customer, ask(room, arrival, departure))).data.code,
        "STAY_OVERLAP",
      );
      assert.equal(
        (await decision(blocked.data.entry, owner, "cancel")).data.entry.status,
        "cancelled",
      );
      const updated = await http(ownerPath, owner, {
        ...apartmentData,
        expectedVersion: apartment.version,
        priceMinor: 11000,
      });
      assert.equal(updated.status, 200);
      assert.equal(
        (await request(apartment, customer, ask(apartment, arrival, departure))).status,
        409,
      );
      apartment = updated.data.unit;
      const fresh = await request(apartment, customer, ask(apartment, arrival, departure));
      assert.equal(fresh.data.entry.totalMinor, 22000);
      const closed = await http(ownerPath, owner, {
        ...apartmentData,
        expectedVersion: apartment.version,
        enabled: false,
        priceMinor: 11000,
      });
      assert.equal(closed.status, 200);
      assert.equal(
        (await http(publicPath)).data.units.some((u) => u.id === apartment.id),
        false,
      );
      assert.equal(
        (await http("mine", customer)).data.entries.some((e) => e.id === fresh.data.entry.id),
        true,
      );
      assert.equal(
        (
          await http(`archive/${business.id}/${apartment.id}`, owner, {
            expectedVersion: closed.data.unit.version,
          })
        ).status,
        409,
      );
      assert.equal(
        (await decision(fresh.data.entry, customer, "cancel")).data.entry.status,
        "cancelled",
      );
      assert.equal(
        (
          await http(`archive/${business.id}/${apartment.id}`, owner, {
            expectedVersion: closed.data.unit.version,
          })
        ).status,
        200,
      );
      assert.equal(
        (await http(ownerPath, owner, fields("Zamjenska soba", "room", []))).status,
        200,
      );
      clock = new Date(Date.UTC(year, 3, 10));
      assert.equal((await request(room, customer, ask(room, arrival, departure))).status, 400);
    },
  );
  await directory.archive(owner.headers, business.id, { expectedVersion: business.version });
}
