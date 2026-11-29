import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createBookingPreviewApi } from "../src/components/preview/booking-preview-api";
import type { BookingEntry, BookingSettings, BookingSlot } from "../src/lib/booking";
import { BookingRequestError, bookingWrite } from "../src/lib/booking-client";

const date = "2030-01-07"; // Monday, inside the explicit Monday–Saturday fixture schedule.
const calendar =
  "mine/businesses/forma/calendar?from=2030-01-01T00%3A00%3A00Z&to=2030-02-01T00%3A00%3A00Z";
function fixture() {
  let clock = new Date("2030-01-06T12:00:00.000Z");
  const api = createBookingPreviewApi({ now: () => clock });
  const service = api.getConfig().services[0];
  assert.ok(service);
  return {
    api,
    service,
    setClock(value: string) {
      clock = new Date(value);
    },
    async slots() {
      const result = await api.customerRequest(
        `businesses/forma/slots?serviceId=${service.id}&date=${date}`,
      );
      return result.slots as BookingSlot[];
    },
    async create(
      slot: BookingSlot,
      key = randomUUID(),
      configurationVersion = api.getConfig().version,
    ) {
      const result = await api.customerRequest(
        "businesses/forma/requests",
        bookingWrite(
          "POST",
          { serviceId: service.id, startsAt: slot.startsAt, configurationVersion },
          key,
        ),
      );
      return result.entry as BookingEntry;
    },
  };
}
function error(code: string, status: number) {
  return (failure: unknown) =>
    failure instanceof BookingRequestError && failure.code === code && failure.status === status;
}

test("preview request holds all services; owner approval and customer cancellation release the same slot", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw new Error("No network is allowed in booking fixtures.");
  });
  const f = fixture(),
    { api } = f;
  const [slot] = await f.slots();
  assert.ok(slot);
  let notifications = 0;
  const initialRevision = api.snapshotVersion(),
    unsubscribe = api.subscribe(() => {
      notifications++;
    });
  const key = randomUUID(),
    entry = await f.create(slot, key);
  assert.match(entry.id, /^[a-f\d-]{36}$/);
  assert.equal(entry.status, "requested");
  assert.equal(
    (await f.slots()).some((item) => item.startsAt === slot.startsAt),
    false,
  );
  const second = api.getConfig().services[1];
  assert.ok(second);
  const otherService = await api.customerRequest(
    `businesses/forma/slots?serviceId=${second.id}&date=${date}`,
  );
  assert.equal(
    otherService.slots.some((item: BookingSlot) => item.startsAt === slot.startsAt),
    false,
  );
  const approved = await api.ownerRequest(
    `entries/${entry.id}/action`,
    bookingWrite("POST", { expectedVersion: 1, action: "approve" }),
  );
  assert.equal(approved.entry.status, "confirmed");
  const mine = await api.customerRequest("mine?page=1");
  assert.equal(mine.entries[0].id, entry.id);
  assert.equal(mine.entries[0].version, 2);
  const cancelled = await api.customerRequest(
    `entries/${entry.id}/action`,
    bookingWrite("POST", { expectedVersion: 2, action: "cancel" }),
  );
  assert.equal(cancelled.entry.status, "cancelled");
  assert.equal((await api.customerRequest("mine?view=upcoming")).entries.length, 0);
  assert.equal((await api.customerRequest("mine?view=history")).entries[0].id, entry.id);
  assert.equal(
    (await f.slots()).some((item) => item.startsAt === slot.startsAt),
    true,
  );
  assert.equal(
    (await f.create(slot, key)).status,
    "cancelled",
    "create replay returns the current entry",
  );
  assert.equal((await api.ownerRequest(calendar)).entries.length, 1);
  assert.equal(api.snapshotVersion(), initialRevision + 3);
  assert.equal(notifications, 3, "reads and replay do not announce phantom mutations");
  unsubscribe();
  assert.equal(fetch.mock.callCount(), 0);
});

test("preview configuration CAS protects selected quotes and retains existing booking snapshots", async () => {
  const f = fixture(),
    { api } = f,
    [slot] = await f.slots();
  assert.ok(slot);
  const key = randomUUID(),
    entry = await f.create(slot, key),
    quote = api.getConfig().version;
  const settings = (await api.ownerRequest("mine/businesses/forma/settings"))
    .settings as BookingSettings;
  const change = {
    ...settings,
    expectedVersion: settings.version,
    services: settings.services.map((service) => ({
      ...service,
      priceMinor: service.priceMinor + 100,
    })),
  };
  const { version: _version, ...body } = change;
  const saved = await api.ownerRequest(
    "mine/businesses/forma/settings",
    bookingWrite("PATCH", body),
  );
  assert.equal(saved.settings.version, quote + 1);
  await assert.rejects(
    api.ownerRequest("mine/businesses/forma/settings", bookingWrite("PATCH", body)),
    error("VERSION_CONFLICT", 409),
  );
  const next = (await f.slots())[0];
  assert.ok(next);
  await assert.rejects(
    f.create(next, randomUUID(), quote),
    error("BOOKING_CONFIGURATION_CHANGED", 409),
  );
  assert.equal((await f.create(slot, key, quote)).priceMinor, entry.priceMinor);
  await assert.rejects(f.create(next, key, quote + 1), error("IDEMPOTENCY_CONFLICT", 409));
  const current = (await api.ownerRequest("mine/businesses/forma/settings"))
    .settings as BookingSettings;
  const { version, ...fields } = current;
  await assert.rejects(
    api.ownerRequest(
      "mine/businesses/forma/settings",
      bookingWrite("PATCH", { ...fields, expectedVersion: version, timezone: "UTC" }),
    ),
    error("BOOKING_TIMEZONE_IN_USE", 409),
  );
  assert.equal(api.getConfig().timezone, "Europe/Sarajevo");
  const otherId = "preview-business-1";
  api.registerBusiness(otherId, "Ogledni posao");
  await assert.rejects(
    api.ownerRequest(
      `mine/businesses/${otherId}/settings`,
      bookingWrite("PATCH", { ...body, expectedVersion: 0 }),
    ),
    error("INVALID_BOOKING_INPUT", 400),
  );
  assert.equal(api.getConfig(otherId).version, 0, "failed settings save stays atomic");
});

test("preview manual appointments and blocks require a reviewed current configuration and preserve receipts", async (t) => {
  for (const change of ["price", "duration", "timezone", "schedule", "enabled"] as const) {
    await t.test(change, async () => {
      const { api, service } = fixture(),
        before = api.getSettings(),
        { version, ...fields } = before;
      const patch =
        change === "price"
          ? {
              services: before.services.map((item) => ({
                ...item,
                priceMinor: item.priceMinor + 100,
              })),
            }
          : change === "duration"
            ? { services: before.services.map((item) => ({ ...item, durationMinutes: 60 })) }
            : change === "timezone"
              ? { timezone: "UTC" }
              : change === "schedule"
                ? { windows: before.windows.map((window) => ({ ...window, endMinute: 960 })) }
                : { enabled: false };
      await api.ownerRequest(
        "mine/businesses/forma/settings",
        bookingWrite("PATCH", { ...fields, ...patch, expectedVersion: version }),
      );
      const reviewed = api.getSettings(),
        revision = api.snapshotVersion(),
        inputs = [
          {
            kind: "manual",
            serviceId: service.id,
            startsAt: "2030-01-07T18:00:00.000Z",
            clientName: "Reviewed fixture client",
          },
          {
            kind: "block",
            startsAt: "2030-01-07T20:00:00.000Z",
            endsAt: "2030-01-07T21:00:00.000Z",
          },
        ];
      const receipts: { body: object; key: string; entry: BookingEntry }[] = [];
      for (const input of inputs) {
        const key = randomUUID();
        await assert.rejects(
          api.ownerRequest(
            "mine/businesses/forma/entries",
            bookingWrite("POST", { ...input, configurationVersion: version }, key),
          ),
          error("BOOKING_CONFIGURATION_CHANGED", 409),
        );
        await assert.rejects(
          api.ownerRequest(
            "mine/businesses/forma/entries",
            bookingWrite("POST", input, randomUUID()),
          ),
          error("BOOKING_CONFIGURATION_CHANGED", 409),
        );
        assert.equal(api.snapshotVersion(), revision + receipts.length);
        assert.equal((await api.ownerRequest(calendar)).entries.length, receipts.length);
        const body = { ...input, configurationVersion: reviewed.version },
          result = await api.ownerRequest(
            "mine/businesses/forma/entries",
            bookingWrite("POST", body, key),
          ),
          entry = result.entry as BookingEntry;
        assert.equal(entry.timezone, reviewed.timezone);
        if (input.kind === "manual") {
          const currentService = reviewed.services.find((item) => item.id === service.id);
          assert.ok(currentService);
          assert.equal(entry.priceMinor, currentService.priceMinor);
          assert.equal(entry.durationMinutes, currentService.durationMinutes);
          assert.equal(
            Date.parse(entry.endsAt) - Date.parse(entry.startsAt),
            currentService.durationMinutes * 60_000,
          );
        }
        receipts.push({ body, key, entry });
      }
      const { version: currentVersion, ...current } = reviewed;
      await api.ownerRequest(
        "mine/businesses/forma/settings",
        bookingWrite("PATCH", { ...current, expectedVersion: currentVersion }),
      );
      const after = api.snapshotVersion();
      for (const receipt of receipts) {
        const replay = await api.ownerRequest(
          "mine/businesses/forma/entries",
          bookingWrite("POST", receipt.body, receipt.key),
        );
        assert.deepEqual(replay.entry, receipt.entry);
        await assert.rejects(
          api.ownerRequest(
            "mine/businesses/forma/entries",
            bookingWrite(
              "POST",
              { ...receipt.body, configurationVersion: api.getSettings().version },
              receipt.key,
            ),
          ),
          error("IDEMPOTENCY_CONFLICT", 409),
        );
      }
      assert.equal(api.snapshotVersion(), after, "replay never creates another mutation");
      assert.equal((await api.ownerRequest(calendar)).entries.length, 2);
    });
  }
});

test("preview blocks can review version zero before any booking settings exist", async () => {
  const { api } = fixture(),
    id = "preview-business-1";
  api.registerBusiness(id, "Empty booking fixture");
  assert.equal(api.getSettings(id).version, 0);
  const input = {
    kind: "block",
    startsAt: "2030-01-07T08:00:00.000Z",
    endsAt: "2030-01-07T09:00:00.000Z",
  };
  const revision = api.snapshotVersion();
  await assert.rejects(
    api.ownerRequest(`mine/businesses/${id}/entries`, bookingWrite("POST", input, randomUUID())),
    error("BOOKING_CONFIGURATION_CHANGED", 409),
  );
  assert.equal(api.snapshotVersion(), revision);
  const created = await api.ownerRequest(
    `mine/businesses/${id}/entries`,
    bookingWrite("POST", { ...input, configurationVersion: 0 }, randomUUID()),
  );
  assert.equal(created.entry.kind, "block");
  assert.equal(created.entry.timezone, api.getSettings(id).timezone);
  assert.equal((await api.ownerRequest(calendar.replace("forma", id))).entries.length, 1);
});

test("preview completion requires an approved customer appointment and elapsed end", async () => {
  const f = fixture(),
    { api } = f,
    [slot] = await f.slots();
  assert.ok(slot);
  const entry = await f.create(slot);
  const move = (id: string, expectedVersion: number, action: string) =>
    api.ownerRequest(`entries/${id}/action`, bookingWrite("POST", { expectedVersion, action }));
  await assert.rejects(move(entry.id, 1, "complete"), error("INVALID_BOOKING_TRANSITION", 409));
  await move(entry.id, 1, "approve");
  await assert.rejects(move(entry.id, 2, "complete"), error("INVALID_BOOKING_TRANSITION", 409));
  f.setClock(slot.endsAt);
  await move(entry.id, 2, "complete");
  await assert.rejects(move(entry.id, 2, "complete"), error("VERSION_CONFLICT", 409));
  await assert.rejects(move(entry.id, 3, "complete"), error("INVALID_BOOKING_TRANSITION", 409));
  const manual = await api.ownerRequest(
    "mine/businesses/forma/entries",
    bookingWrite(
      "POST",
      {
        kind: "manual",
        serviceId: f.service.id,
        configurationVersion: api.getSettings().version,
        startsAt: "2030-01-07T18:00:00.000Z",
        clientName: "Ogledna osoba",
      },
      randomUUID(),
    ),
  );
  f.setClock(manual.entry.endsAt);
  await move(manual.entry.id, 1, "complete");
  const block = await api.ownerRequest(
    "mine/businesses/forma/entries",
    bookingWrite(
      "POST",
      {
        kind: "block",
        configurationVersion: api.getSettings().version,
        startsAt: "2030-01-08T18:00:00.000Z",
        endsAt: "2030-01-08T19:00:00.000Z",
      },
      randomUUID(),
    ),
  );
  f.setClock(block.entry.endsAt);
  await assert.rejects(
    move(block.entry.id, 1, "complete"),
    error("INVALID_BOOKING_TRANSITION", 409),
  );
});

test("preview draft settings begin disabled, reads are isolated copies and disabled public booking still permits private blocks", async () => {
  const { api } = fixture();
  assert.deepEqual(api.getConfig("unknown").services, []);
  assert.equal(api.getConfig("unknown").enabled, false);
  api.registerBusiness("preview-business-1", "Novi ogledni posao");
  const draft = (await api.ownerRequest("mine/businesses/preview-business-1/settings")).settings;
  assert.equal(draft.version, 0);
  assert.equal(draft.enabled, false);
  await api.ownerRequest(
    "mine/businesses/preview-business-1/settings",
    bookingWrite("PATCH", {
      expectedVersion: 0,
      enabled: true,
      timezone: draft.timezone,
      windows: [],
      services: [],
    }),
  );
  assert.equal(api.getSettings("preview-business-1").enabled, true);
  assert.equal(
    api.getConfig("preview-business-1").enabled,
    false,
    "public readiness is distinct from owner opt-in",
  );
  const ownerSettings = api.getSettings("preview-business-1");
  ownerSettings.enabled = false;
  assert.equal(
    api.getSettings("preview-business-1").enabled,
    true,
    "owner selector also returns an isolated copy",
  );
  const settings = (await api.ownerRequest("mine/businesses/forma/settings"))
    .settings as BookingSettings;
  const service = settings.services[0];
  assert.ok(service);
  service.priceMinor = 999;
  assert.notEqual(api.getConfig().services[0]?.priceMinor, 999);
  const { version, ...fields } = settings;
  await api.ownerRequest(
    "mine/businesses/forma/settings",
    bookingWrite("PATCH", { ...fields, expectedVersion: version, enabled: false }),
  );
  assert.equal(api.getConfig().enabled, false);
  assert.deepEqual(api.getConfig().services, []);
  const created = await api.ownerRequest(
    "mine/businesses/forma/entries",
    bookingWrite(
      "POST",
      {
        kind: "block",
        configurationVersion: api.getSettings().version,
        startsAt: "2030-01-07T08:00:00Z",
        endsAt: "2030-01-07T09:00:00Z",
      },
      randomUUID(),
    ),
  );
  assert.equal(created.entry.kind, "block");
  assert.equal(created.entry.clientEmail, null);
});

test("preview transport rejects external paths, unknown/private access, aborted writes and unsupported parameters without fetching", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw new Error("Unexpected network.");
  });
  const { api } = fixture();
  await assert.rejects(
    api.customerRequest("https://example.com/api"),
    error("INVALID_BOOKING_INPUT", 400),
  );
  await assert.rejects(api.customerRequest("businesses/unknown"), error("BUSINESS_NOT_FOUND", 404));
  await assert.rejects(
    api.customerRequest("mine/businesses/forma/settings"),
    error("OWNER_REQUIRED", 403),
  );
  await assert.rejects(
    api.customerRequest("mine?page=1&page=2"),
    error("INVALID_BOOKING_INPUT", 400),
  );
  await assert.rejects(
    api.customerRequest("mine?ownerId=other"),
    error("INVALID_BOOKING_INPUT", 400),
  );
  for (const path of ["mine?view=all", "mine?view=upcoming&view=history", "mine?view="])
    await assert.rejects(api.customerRequest(path), error("INVALID_BOOKING_INPUT", 400));
  const controller = new AbortController();
  controller.abort();
  const before = api.snapshotVersion();
  await assert.rejects(
    api.ownerRequest("mine/businesses/forma/settings", {
      ...bookingWrite("PATCH", {}),
      signal: controller.signal,
    }),
    { name: "AbortError" },
  );
  assert.equal(api.snapshotVersion(), before);
  assert.equal(fetch.mock.callCount(), 0);
});

test("preview appointments put the nearest active booking first and keep every other entry in history", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw new Error("No network is allowed in booking fixtures.");
  });
  const f = fixture(),
    { api } = f,
    { version, ...fields } = api.getSettings();
  await api.ownerRequest(
    "mine/businesses/forma/settings",
    bookingWrite("PATCH", {
      ...fields,
      expectedVersion: version,
      timezone: "UTC",
      windows: Array.from({ length: 7 }, (_, index) => ({
        weekday: index + 1,
        startMinute: 540,
        endMinute: 1020,
      })),
    }),
  );
  f.setClock("2030-01-20T12:00:00.000Z");
  const entries: BookingEntry[] = [];
  for (let index = 0; index < 30; index++) {
    const startsAt = `2030-01-${21 + Math.floor(index / 6)}T${String(9 + (index % 6)).padStart(2, "0")}:00:00.000Z`;
    entries.push(
      await f.create({
        startsAt,
        endsAt: new Date(Date.parse(startsAt) + 45 * 60_000).toISOString(),
      }),
    );
  }
  for (const index of [1, 2, 3, 4]) {
    const entry = entries[index];
    assert.ok(entry);
    entries[index] = (
      await api.ownerRequest(
        `entries/${entry.id}/action`,
        bookingWrite("POST", {
          expectedVersion: entry.version,
          action: "approve",
        }),
      )
    ).entry;
  }
  for (const [index, action] of [
    [28, "cancel"],
    [29, "decline"],
  ] as const) {
    const entry = entries[index];
    assert.ok(entry);
    entries[index] = (
      await api.ownerRequest(
        `entries/${entry.id}/action`,
        bookingWrite("POST", {
          expectedVersion: entry.version,
          action,
        }),
      )
    ).entry;
  }
  const completed = entries[2];
  assert.ok(completed);
  f.setClock(completed.endsAt);
  entries[2] = (
    await api.ownerRequest(
      `entries/${completed.id}/action`,
      bookingWrite("POST", {
        expectedVersion: completed.version,
        action: "complete",
      }),
    )
  ).entry;
  f.setClock("2030-01-21T12:45:00.000Z");
  const current = await api.customerRequest("mine?view=upcoming&page=1"),
    second = await api.customerRequest("mine?view=upcoming&page=2"),
    history = await api.customerRequest("mine?view=history"),
    original = await api.customerRequest("mine?page=1");
  assert.equal(current.asOf, "2030-01-21T12:45:00.000Z");
  assert.equal(current.view, "upcoming");
  assert.equal(current.entries.length, 20);
  assert.equal(current.hasMore, true);
  assert.equal(second.hasMore, false);
  assert.deepEqual(
    [...current.entries, ...second.entries].map((entry: BookingEntry) => entry.id),
    entries.slice(4, 28).map((entry) => entry.id),
  );
  assert.deepEqual(
    history.entries.map((entry: BookingEntry) => entry.id),
    [entries[29], entries[28], ...entries.slice(0, 4).toReversed()].map((entry) => entry?.id),
  );
  assert.equal(
    new Set(
      [...current.entries, ...second.entries, ...history.entries].map(
        (entry: BookingEntry) => entry.id,
      ),
    ).size,
    30,
  );
  assert.equal(
    original.entries[0].id,
    entries[29]?.id,
    "Requests without a view retain the legacy descending order.",
  );
  assert.equal((await api.ownerRequest("mine?view=upcoming")).entries.length, 0);
  assert.equal((await api.ownerRequest("mine?view=history")).entries.length, 0);
  f.setClock("2030-01-21T13:15:00.000Z");
  assert.equal(
    (await api.customerRequest("mine?view=upcoming")).entries[0].id,
    entries[4]?.id,
    "The appointment in progress stays visible.",
  );
  f.setClock("2030-01-21T13:45:00.000Z");
  assert.equal(
    (await api.customerRequest("mine?view=history")).entries.some(
      (entry: BookingEntry) => entry.id === entries[4]?.id,
    ),
    true,
  );
  assert.equal(
    (await api.customerRequest("mine?view=upcoming")).entries.some(
      (entry: BookingEntry) => entry.id === entries[4]?.id,
    ),
    false,
  );
  f.setClock("2030-01-26T00:00:00.000Z");
  const older = await api.customerRequest("mine?view=history&page=1"),
    oldest = await api.customerRequest("mine?view=history&page=2");
  assert.equal(older.hasMore, true);
  assert.equal(oldest.hasMore, false);
  assert.deepEqual(
    [...older.entries, ...oldest.entries].map((entry: BookingEntry) => entry.id),
    entries.toReversed().map((entry) => entry.id),
    "Expired active entries remain reachable through every history page.",
  );
  assert.equal((await api.customerRequest("mine?view=upcoming")).entries.length, 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test("preview staff: women only needs a listed woman, a staff change renews the quote and the appointment keeps its own copy", async () => {
  const f = fixture(),
    { api, service } = f,
    slots = await f.slots();
  const first = slots[0];
  assert.ok(first);
  const second = slots.find((slot) => slot.startsAt >= first.endsAt);
  assert.ok(second);
  const third = slots.find((slot) => slot.startsAt >= second.endsAt);
  assert.ok(third);
  const staff = api.getConfig().staff ?? [];
  const woman = staff.find((person) => person.woman),
    man = staff.find((person) => !person.woman);
  assert.ok(woman && man);
  const ask = (slot: BookingSlot, extra: Record<string, unknown>, key = randomUUID()) =>
    api.customerRequest(
      "businesses/forma/requests",
      bookingWrite(
        "POST",
        {
          serviceId: service.id,
          startsAt: slot.startsAt,
          configurationVersion: api.getConfig().version,
          ...extra,
        },
        key,
      ),
    );
  await assert.rejects(ask(first, { womenOnly: true }), error("BOOKING_STAFF_REQUIRED", 409));
  await assert.rejects(
    ask(first, { womenOnly: true, staffId: man.id }),
    error("BOOKING_STAFF_REQUIRED", 409),
  );
  await assert.rejects(
    ask(first, { staffId: randomUUID() }),
    error("BOOKING_STAFF_UNAVAILABLE", 409),
  );
  await assert.rejects(ask(first, { womenOnly: "da" }), error("INVALID_BOOKING_INPUT", 400));
  // Nothing was held by the refused requests.
  assert.equal((await f.slots())[0]?.startsAt, first.startsAt);

  const key = randomUUID();
  const entry = (await ask(first, { womenOnly: true, staffId: woman.id }, key))
    .entry as BookingEntry;
  assert.deepEqual(
    [entry.staffId, entry.staffName, entry.staffWoman, entry.womenOnly],
    [woman.id, woman.name, true, true],
  );
  // The same key without the wish is another request.
  await assert.rejects(ask(first, { staffId: woman.id }, key), error("IDEMPOTENCY_CONFLICT", 409));
  const free = (await ask(second, { staffId: man.id })).entry as BookingEntry;
  assert.deepEqual([free.staffName, free.staffWoman, free.womenOnly], [man.name, false, false]);
  const plain = await f.create(third);
  assert.deepEqual([plain.staffId, plain.staffName, plain.womenOnly], [null, null, false]);

  // A save without the staff key (the native app) leaves the people as they are.
  const settings = (await api.ownerRequest("mine/businesses/forma/settings"))
    .settings as BookingSettings;
  const { version, staff: saved, ...fields } = settings;
  assert.equal(saved?.length, 3);
  const untouched = (
    await api.ownerRequest(
      "mine/businesses/forma/settings",
      bookingWrite("PATCH", { ...fields, expectedVersion: version }),
    )
  ).settings as BookingSettings;
  assert.deepEqual(untouched.staff, saved);

  // The owner unmarks and renames her and removes him: the version moves, the open form is stale.
  const quote = api.getConfig().version;
  const changed = (
    await api.ownerRequest(
      "mine/businesses/forma/settings",
      bookingWrite("PATCH", {
        ...fields,
        expectedVersion: untouched.version,
        staff: [
          { id: woman.id, name: "Druga osoba", title: null, woman: false },
          { name: "Hana Mešić", title: "Maserka", woman: true },
        ],
      }),
    )
  ).settings as BookingSettings;
  assert.equal(changed.version, quote + 1);
  assert.deepEqual(
    changed.staff?.map((person) => [person.name, person.title, person.woman]),
    [
      ["Druga osoba", null, false],
      ["Hana Mešić", "Maserka", true],
    ],
  );
  const next = (await f.slots())[0];
  assert.ok(next);
  await assert.rejects(
    api.customerRequest(
      "businesses/forma/requests",
      bookingWrite(
        "POST",
        {
          serviceId: service.id,
          startsAt: next.startsAt,
          configurationVersion: quote,
          staffId: woman.id,
          womenOnly: true,
        },
        randomUUID(),
      ),
    ),
    error("BOOKING_CONFIGURATION_CHANGED", 409),
  );
  // With the new list she is no longer marked, and he is gone.
  await assert.rejects(
    ask(next, { womenOnly: true, staffId: woman.id }),
    error("BOOKING_STAFF_REQUIRED", 409),
  );
  await assert.rejects(ask(next, { staffId: man.id }), error("BOOKING_STAFF_UNAVAILABLE", 409));
  // A removed person cannot be brought back by the old id.
  await assert.rejects(
    api.ownerRequest(
      "mine/businesses/forma/settings",
      bookingWrite("PATCH", {
        ...fields,
        expectedVersion: changed.version,
        staff: [{ id: man.id, name: man.name, title: null, woman: true }],
      }),
    ),
    error("INVALID_BOOKING_INPUT", 400),
  );
  // Both appointments still read as they were asked for, for the owner and for the customer.
  const day = (await api.ownerRequest(calendar)).entries as BookingEntry[];
  assert.deepEqual(
    day.map((item) => [item.staffName, item.staffWoman, item.womenOnly]),
    [
      [woman.name, true, true],
      [man.name, false, false],
      [null, null, false],
    ],
  );
  const mine = (await api.customerRequest("mine")).entries as BookingEntry[];
  assert.equal(mine.find((item) => item.id === entry.id)?.staffName, woman.name);
  const approved = (
    await api.ownerRequest(
      `entries/${entry.id}/action`,
      bookingWrite("POST", { expectedVersion: entry.version, action: "approve" }),
    )
  ).entry as BookingEntry;
  assert.deepEqual(
    [approved.status, approved.staffName, approved.womenOnly],
    ["confirmed", woman.name, true],
  );
});

test("preview staff are public only while booking is offered, and at most 20 are kept", async () => {
  const { api } = fixture();
  assert.equal(api.getConfig().staff?.length, 3);
  const settings = (await api.ownerRequest("mine/businesses/forma/settings"))
    .settings as BookingSettings;
  const { version, ...fields } = settings;
  const person = { name: "Lana", title: null, woman: true };
  await assert.rejects(
    api.ownerRequest(
      "mine/businesses/forma/settings",
      bookingWrite("PATCH", {
        ...fields,
        expectedVersion: version,
        staff: Array.from({ length: 21 }, () => person),
      }),
    ),
    error("INVALID_BOOKING_INPUT", 400),
  );
  await api.ownerRequest(
    "mine/businesses/forma/settings",
    bookingWrite("PATCH", { ...fields, enabled: false, expectedVersion: version }),
  );
  assert.deepEqual(api.getConfig().staff, []);
  assert.equal(api.getSettings().staff?.length, 3);
});
