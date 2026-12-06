import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { administrationCheck, administrationWhileClosed } from "../../src/server/closed-api.ts";
import { mapPointAuditReason } from "../../src/server/directory/service.ts";
import { createMapPointsHttpHandler } from "../../src/server/map-points-http.ts";

/**
 * "Tačke na mapi" (the owner's decision of 2026-12-05): the administration sets the point of a
 * published business that states an address and has none, as its own edit of a business does,
 * and only fills a point that is still empty. Every business here is made up. Run before the
 * administration is separated, while `owner` still holds the administrator's role.
 */
export async function testMapPoints(
  t,
  { auth, pool, directory, directoryRequest, owner, member, other, categoryId, baseURL },
) {
  const made = [];
  async function fixture(title, change = {}) {
    const id = randomUUID();
    const value = {
      status: "published",
      addressLine: "Primjer ulica 12",
      city: "Tuzla",
      latitude: null,
      longitude: null,
      ...change,
    };
    await pool.query(
      `INSERT INTO directory_business (id,owner_user_id,title,category_id,status,package_access,
                                       published_at,address_line,city,country_code,latitude,
                                       longitude)
       VALUES($1,$2,$3,$4,$5,'first_year',CASE WHEN $5='published' THEN now() END,$6,$7,'BA',
              $8,$9)`,
      [
        id,
        member.user.id,
        title,
        categoryId,
        value.status,
        value.addressLine,
        value.city,
        value.latitude,
        value.longitude,
      ],
    );
    made.push(id);
    return id;
  }
  const row = async (id) =>
    (
      await pool.query(
        `SELECT latitude,longitude,version,status,is_verified,is_featured,sister_led,
                women_only_service,package_access,verification_version,editorial_revision
           FROM directory_business WHERE id=$1`,
        [id],
      )
    ).rows[0];
  const audits = async (id) =>
    (
      await pool.query(
        `SELECT actor_user_id,action,previous_status,next_status,previous_version,next_version,
                reason
           FROM directory_moderation_audit WHERE business_id=$1 ORDER BY created_at,id`,
        [id],
      )
    ).rows;
  const counts = async () =>
    (
      await pool.query(
        `SELECT (SELECT count(*)::int FROM account_notice_mail) AS notices,
                (SELECT count(*)::int FROM directory_moderation_audit) AS audits`,
      )
    ).rows[0];

  let closed = false;
  const handler = administrationWhileClosed(createMapPointsHttpHandler(directory, baseURL), {
    closed: () => closed,
    administration: administrationCheck(() => ({ auth, pool })),
  });
  async function ask(method, actor, body, extra = {}) {
    const headers = new Headers(actor?.headers);
    if (!actor) headers.set("origin", baseURL);
    if (extra.origin) headers.set("origin", extra.origin);
    if (actor) headers.set("X-AhiBizz-Account-ID", extra.account ?? actor.user.id);
    if (body !== undefined) headers.set("content-type", extra.type ?? "application/json");
    const response = await handler(
      new Request(new URL(extra.path ?? "/api/admin/map-points", baseURL), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    return { status: response.status, data: await response.json() };
  }
  const item = (businessId, version = 1, latitude = 44.5384, longitude = 18.6671) => ({
    businessId,
    latitude,
    longitude,
    version,
  });

  await t.test(
    "the list names published businesses with an address and no point, to the administration only",
    async () => {
      const waiting = await fixture("Tacke QA ceka");
      const pointed = await fixture("Tacke QA ima tacku", { latitude: 44.5, longitude: 18.6 });
      const draft = await fixture("Tacke QA nacrt", { status: "draft" });
      const bare = await fixture("Tacke QA bez adrese", { addressLine: null });
      const blank = await fixture("Tacke QA prazna adresa", { addressLine: "   " });

      assert.equal((await ask("GET", undefined)).status, 401);
      assert.deepEqual(await ask("GET", member), {
        status: 403,
        data: { code: "OWNER_REQUIRED" },
      });
      assert.equal((await ask("GET", owner, undefined, { account: member.user.id })).status, 401);
      assert.equal(
        (await ask("GET", owner, undefined, { path: "/api/admin/map-points?q=1" })).status,
        404,
      );

      const listed = await ask("GET", owner);
      assert.equal(listed.status, 200);
      assert.equal(listed.data.more, false);
      const ids = listed.data.businesses.map((business) => business.id);
      assert.ok(ids.includes(waiting));
      for (const id of [pointed, draft, bare, blank]) assert.ok(!ids.includes(id), id);
      assert.deepEqual(
        listed.data.businesses.find((business) => business.id === waiting),
        {
          id: waiting,
          title: "Tacke QA ceka",
          addressLine: "Primjer ulica 12",
          city: "Tuzla",
          countryCode: "BA",
          version: 1,
        },
      );
    },
  );

  await t.test(
    "a write fills an empty point with an audit row and a version step, and nothing else",
    async () => {
      const first = await fixture("Tacke QA prva");
      const second = await fixture("Tacke QA druga");
      const pointed = await fixture("Tacke QA vec ima", { latitude: 43.1, longitude: 17.2 });
      const stale = await fixture("Tacke QA stara verzija");
      const draft = await fixture("Tacke QA nacrt dva", { status: "draft" });
      const bare = await fixture("Tacke QA bez adrese dva", { addressLine: null });
      const reviewed = await fixture("Tacke QA izmjene cekaju");
      await pool.query(
        `UPDATE directory_business SET editorial_revision='{"fields":{"city":"Zenica"}}'::jsonb
          WHERE id=$1`,
        [reviewed],
      );
      const missing = randomUUID();
      const before = await row(first);
      const start = await counts();

      // Anyone but the administration is refused before a business is touched.
      assert.equal((await ask("POST", undefined, { items: [item(first)] })).status, 401);
      // A stranger learns nothing from bad input either: who asks is settled first.
      assert.equal((await ask("POST", member, { items: [] })).status, 403);
      for (const actor of [member, other])
        assert.deepEqual(await ask("POST", actor, { items: [item(first)] }), {
          status: 403,
          data: { code: "OWNER_REQUIRED" },
        });
      assert.deepEqual(
        await ask("POST", owner, { items: [item(first)] }, { origin: "https://other.invalid" }),
        { status: 403, data: { code: "INVALID_ORIGIN" } },
      );
      assert.equal(
        (await ask("POST", owner, { items: [item(first)] }, { type: "text/plain" })).status,
        415,
      );
      assert.equal((await ask("PATCH", owner, { items: [item(first)] })).status, 405);

      // Out-of-range or malformed input refuses the whole request; nothing of it is written.
      for (const body of [
        {},
        { items: [] },
        { items: "all" },
        { items: [item(first), item(first)] },
        { items: [item(first, 1, 90.01, 18)] },
        { items: [item(first, 1, -91, 18)] },
        { items: [item(first, 1, 44, 180.5)] },
        { items: [item(first, 1, 44, -181)] },
        { items: [item(first, 1, "44.5", 18)] },
        { items: [item(first, 1, null, null)] },
        { items: [item(first, 1, Number.NaN, 18)] },
        { items: [item(first, 0)] },
        { items: [item(first, "1")] },
        { items: [item("not-a-business")] },
        { items: [{ businessId: first, latitude: 44, longitude: 18 }] },
        { items: [{ ...item(first), verified: true }] },
        { items: [item(second), item(first, 1, 95, 18)] },
        { items: Array.from({ length: 51 }, () => item(randomUUID())) },
        { items: [item(first)], notify: true },
      ])
        assert.equal((await ask("POST", owner, body)).status, 400, JSON.stringify(body));
      assert.deepEqual(await row(first), before);
      assert.equal((await row(second)).latitude, null);
      assert.deepEqual(await counts(), start);

      const done = await ask("POST", owner, {
        items: [
          item(first),
          item(pointed),
          item(stale, 7),
          item(draft),
          item(bare),
          item(reviewed),
          item(missing),
          item(second, 1, -33.9, 151.2),
        ],
      });
      assert.equal(done.status, 200);
      assert.deepEqual(done.data.results, [
        { businessId: first, result: "set", version: 2 },
        { businessId: pointed, result: "skipped", reason: "HAS_POINT" },
        { businessId: stale, result: "skipped", reason: "VERSION_CONFLICT" },
        { businessId: draft, result: "skipped", reason: "NOT_PUBLISHED" },
        { businessId: bare, result: "skipped", reason: "NO_ADDRESS" },
        { businessId: reviewed, result: "skipped", reason: "REVIEW_REQUIRED" },
        { businessId: missing, result: "skipped", reason: "NOT_FOUND" },
        { businessId: second, result: "set", version: 2 },
      ]);

      // The point and the version changed; no mark, package, status or review did.
      assert.deepEqual(await row(first), {
        ...before,
        latitude: 44.5384,
        longitude: 18.6671,
        version: 2,
      });
      assert.deepEqual(
        [(await row(second)).latitude, (await row(second)).longitude],
        [-33.9, 151.2],
      );
      for (const id of [first, second])
        assert.deepEqual(await audits(id), [
          {
            actor_user_id: owner.user.id,
            action: "owner-update",
            previous_status: "published",
            next_status: "published",
            previous_version: 1,
            next_version: 2,
            reason: mapPointAuditReason,
          },
        ]);
      // The skipped ones are untouched and unrecorded.
      assert.deepEqual(
        [
          (await row(pointed)).latitude,
          (await row(pointed)).longitude,
          (await row(pointed)).version,
        ],
        [43.1, 17.2, 1],
      );
      for (const id of [stale, draft, bare, reviewed]) {
        const current = await row(id);
        assert.deepEqual([current.latitude, current.longitude, current.version], [null, null, 1]);
        assert.deepEqual(await audits(id), []);
      }
      const end = await counts();
      assert.equal(end.audits, start.audits + 2);
      assert.equal(end.notices, start.notices, "no mail or notice is queued");

      // A point that was set is never written over, with either version.
      const again = await ask("POST", owner, {
        items: [item(first, 1, 10, 10), item(second, 2, 10, 10)],
      });
      assert.deepEqual(
        again.data.results.map((line) => line.reason),
        ["HAS_POINT", "HAS_POINT"],
      );
      assert.equal((await row(first)).latitude, 44.5384);
      assert.equal((await row(second)).version, 2);
      // And they left the list.
      const ids = (await ask("GET", owner)).data.businesses.map((business) => business.id);
      assert.ok(!ids.includes(first) && !ids.includes(second));
      assert.ok(ids.includes(stale) && ids.includes(reviewed));
    },
  );

  await t.test(
    "while the app is closed only the administration reads and writes; others get APP_CLOSED",
    async () => {
      const waiting = await fixture("Tacke QA zatvoreno");
      closed = true;
      try {
        for (const actor of [undefined, member, other]) {
          assert.deepEqual(await ask("GET", actor), { status: 403, data: { code: "APP_CLOSED" } });
          assert.deepEqual(await ask("POST", actor, { items: [item(waiting)] }), {
            status: 403,
            data: { code: "APP_CLOSED" },
          });
        }
        assert.equal((await row(waiting)).latitude, null);
        const listed = await ask("GET", owner);
        assert.equal(listed.status, 200);
        assert.ok(listed.data.businesses.some((business) => business.id === waiting));
        assert.deepEqual((await ask("POST", owner, { items: [item(waiting)] })).data.results, [
          { businessId: waiting, result: "set", version: 2 },
        ]);
        assert.equal((await row(waiting)).latitude, 44.5384);
      } finally {
        closed = false;
      }
    },
  );

  // Leave the member's account as it was found: later cases count its businesses.
  for (const id of made) {
    const current = await row(id);
    const result = await directoryRequest("DELETE", `/api/directory/mine/${id}`, {
      actor: owner,
      body: { expectedVersion: current.version },
    });
    assert.ok([200, 404].includes(result.status), `${id}: ${result.status}`);
  }
}
