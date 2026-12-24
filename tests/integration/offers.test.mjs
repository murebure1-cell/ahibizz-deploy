import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { holdPackage } from "./package-fixture.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

// Akcije i kasa (migration 0116) against a real, isolated PostgreSQL schema: the buyer's pass and
// the seller's scan beside the counter code of 0102, the one use both write, the bounds, the
// picture and the quiet publish, saved offers, the export, and what erasure takes along.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated offers: the buyer's pass, the till, saved offers", {
    timeout: 120000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env),
      suffix = randomBytes(10).toString("hex"),
      schema = `ci_offers_${suffix}`;
    const { Pool } = await import("pg"),
      administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool,
      created = false;
    const outside = async () =>
      (
        await administration.query(
          "SELECT schemaname,tablename FROM pg_catalog.pg_tables WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema' AND schemaname <> $1 ORDER BY schemaname,tablename",
          [schema],
        )
      ).rows;
    try {
      assert.deepEqual(
        (await administration.query("SELECT current_database() AS db,current_user AS role")).rows,
        [{ db: "ahibizz_ci", role: "ahibizz_ci" }],
      );
      const baseline = await outside();
      await administration.query(`CREATE SCHEMA "${schema}"`);
      created = true;
      pool = new Pool({ ...configuration, max: 6, options: `-c search_path=${schema}` });
      pool.on("error", () => {});
      const migrations = await loadMigrations();
      assert.ok(migrations.some((row) => row.version === "0116_offer_passes.sql"));
      await runMigrations({ pool, migrations });
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });

      const { createOfferService, readPublicOffers, purgeOfferRedemptions } = await import(
        "../../src/server/offers/service.ts"
      );
      const { announceOffers } = await import("../../src/server/offers/notify.ts");

      // Accounts and their sessions are written as rows; the session is read from a header, and
      // the service still checks the account and the session row itself.
      const sessions = new Map();
      const auth = {
        api: { getSession: async ({ headers }) => sessions.get(headers.get("x-fixture")) ?? null },
      };
      const actor = async (name, role = "member") => {
        const id = `offers_${sessions.size}_${suffix}`,
          session = { id: `s_${id}`, userId: id, token: `t_${id}` };
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
           VALUES($1,$2,$3,true,$4,'approved')`,
          [id, name, `${id}@offers-fixture.invalid`, role],
        );
        await pool.query(
          `INSERT INTO auth_session(id,"expiresAt",token,"userId") VALUES($1,now()+interval '1 hour',$2,$3)`,
          [session.id, session.token, id],
        );
        sessions.set(id, { session, user: { id } });
        return { id, headers: new Headers({ "x-fixture": id, "X-AhiBizz-Account-ID": id }) };
      };
      const baker = await actor("Baker Fixture"),
        butcher = await actor("Butcher Fixture"),
        admin = await actor("Admin Fixture", "owner"),
        lejla = await actor("Lejla Hodžić"),
        amra = await actor("Amra Kovač"),
        emir = await actor("Emir Begić"),
        selma = await actor("Selma Ćatić");
      await holdPackage(pool, { user: { id: baker.id } }, "business", { user: { id: admin.id } });
      const category = randomUUID();
      await pool.query(
        "INSERT INTO directory_category(id,name,slug) VALUES($1,'Offers fixture','offers-fixture')",
        [category],
      );
      const business = async (owner, title) => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,published_at)
           VALUES($1,$2,$3,$4,'Tuzla','published',now())`,
          [id, owner.id, title, category],
        );
        return id;
      };
      const pekara = await business(baker, "Pekara Zrno"),
        mesnica = await business(butcher, "Mesnica Kamenica");
      const service = createOfferService(auth, pool);
      const denied = (run, status, code) =>
        assert.rejects(run, (error) => error.status === status && error.code === code);
      const count = async (sql, values = []) =>
        (await pool.query(`SELECT count(*)::integer AS n FROM ${sql}`, values)).rows[0].n;
      const day = (
        await pool.query("SELECT (now() AT TIME ZONE 'Europe/Sarajevo')::date::text AS day")
      ).rows[0].day;
      const offer = async (more = {}, owner = baker, at = pekara) =>
        (
          await service.create(owner.headers, at, {
            title: "Svi kolači",
            kind: "percent",
            value: 20,
            repeat: "once",
            startsOn: day,
            endsOn: day,
            ...more,
          })
        ).id;
      const take = async (buyer, id) => (await service.pass(buyer.headers, id)).pass;
      const scan = (owner, body) => service.redeemPass(owner.headers, body);
      const counterCode = async (id) => (await service.counter(baker.headers, id)).code.token;
      const once = await offer(),
        daily = await offer({ title: "Kafa uz doručak", repeat: "daily" });

      await t.test("one live offer by its id, with its picture slot", async () => {
        const [shown] = await readPublicOffers(pool, { offerId: once });
        assert.deepEqual(
          [shown.id, shown.businessTitle, shown.title, shown.photoSlot],
          [once, "Pekara Zrno", "Svi kolači", null],
        );
        assert.deepEqual(await readPublicOffers(pool, { offerId: randomUUID() }), []);
        assert.deepEqual(await readPublicOffers(pool, { offerId: "x" }), []);
      });

      await t.test(
        "a picture must be a real gallery slot, and a quiet offer tells nobody",
        async () => {
          await denied(() => offer({ photoSlot: 3 }), 400, "OFFER_PHOTO_INVALID");
          await denied(() => offer({ photoSlot: 9 }), 400, "OFFER_PHOTO_INVALID");
          await pool.query(
            `INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version)
           VALUES($1,'gallery',3,'\\x00'::bytea,'image/webp',100,100,1)`,
            [pekara],
          );
          const stuck = await offer({ title: "Zapela" });
          const loud = await offer({ title: "S fotografijom", photoSlot: 3 });
          const quiet = await offer({ title: "Tiha akcija", notify: false });
          assert.equal((await readPublicOffers(pool, { offerId: loud }))[0].photoSlot, 3);
          const own = (await service.own(baker.headers, pekara)).offers;
          assert.equal(own.find((row) => row.id === loud).photoSlot, 3);
          // Selma follows the bakery: she hears of every offer but the quiet one.
          await pool.query(
            "INSERT INTO business_favorite(user_id,business_id,saved,version) VALUES($1,$2,true,1)",
            [selma.id, pekara],
          );
          await pool.query("UPDATE business_offer SET notified_at=now() WHERE id IN ($1,$2)", [
            once,
            daily,
          ]);
          const noon = new Date("2026-12-16T11:00:00Z");
          const told = async () =>
            (
              await pool.query(
                "SELECT subject_id FROM account_activity WHERE recipient_id=$1 AND kind='offer' ORDER BY created_at",
                [selma.id],
              )
            ).rows.map((row) => row.subject_id);
          // The oldest cannot be announced: the one after it goes out, and it is tried again.
          await pool.query(
            `ALTER TABLE account_activity ADD CONSTRAINT stuck_fixture CHECK (subject_id<>'${stuck}') NOT VALID`,
          );
          await assert.rejects(announceOffers(pool, noon), { constraint: "stuck_fixture" });
          assert.deepEqual(await told(), [loud]);
          await pool.query("ALTER TABLE account_activity DROP CONSTRAINT stuck_fixture");
          // One a day is the most one person gets (0139), so the first is made yesterday's.
          await pool.query(
            "UPDATE account_activity SET created_at=created_at-interval '1 day' WHERE recipient_id=$1",
            [selma.id],
          );
          assert.equal(await announceOffers(pool, noon), 1);
          assert.deepEqual(await told(), [loud, stuck]);
          const third = await offer({ title: "Treća" });
          assert.equal(await announceOffers(pool, noon), 0);
          assert.deepEqual(await told(), [loud, stuck]);
          // A picture taken out of the gallery is no longer named.
          await pool.query(
            "DELETE FROM directory_business_image WHERE business_id=$1 AND kind='gallery'",
            [pekara],
          );
          assert.equal((await readPublicOffers(pool, { offerId: loud }))[0].photoSlot, null);
          for (const id of [stuck, loud, quiet, third]) await service.end(baker.headers, id);
        },
      );

      let lejlaUse;
      await t.test("the buyer shows a pass, the seller scans it, and it is one use", async () => {
        await denied(() => service.pass(baker.headers, once), 403, "OFFER_OWN_BUSINESS");
        await denied(() => service.pass(lejla.headers, randomUUID()), 404, "OFFER_NOT_FOUND");
        const first = await take(lejla, once);
        assert.match(first.token, /^p\.[A-Za-z0-9_-]{22}$/);
        assert.match(first.code, /^[0-9]{4}$/);
        assert.deepEqual(
          [first.label, first.secondsLeft, first.offer.id, first.offer.businessTitle],
          ["ZRNO", 120, once, "Pekara Zrno"],
        );
        const left = Date.parse(first.expiresAt) - Date.now();
        assert.ok(left > 100_000 && left < 125_000, "two minutes");
        // Only the hash is stored.
        assert.equal(
          await count("business_offer_pass WHERE id=$1 AND token_hash=sha256($2::bytea)", [
            first.id,
            first.token,
          ]),
          1,
        );
        assert.deepEqual(await service.passState(lejla.headers, first.id), {
          state: "waiting",
          checkCode: null,
          at: null,
        });
        await denied(() => service.passState(amra.headers, first.id), 404, "OFFER_PASS_NOT_FOUND");
        // A new pass ends the earlier one.
        const second = await take(lejla, once);
        assert.equal((await service.passState(lejla.headers, first.id)).state, "expired");
        await denied(() => scan(baker, { token: first.token }), 410, "OFFER_CODE_EXPIRED");
        // Another owner's till and a member's phone do not read it.
        await denied(() => scan(butcher, { token: second.token }), 404, "OFFER_CODE_INVALID");
        await denied(() => scan(amra, { token: second.token }), 404, "OFFER_CODE_INVALID");
        for (const body of [
          { token: "x" },
          { token: second.token.slice(0, -1) },
          { code: second.code },
          { businessId: pekara, code: "12" },
          { businessId: "x", code: second.code },
          {},
          null,
        ])
          await denied(() => scan(baker, body), 400, "OFFER_CODE_INVALID");
        lejlaUse = await scan(baker, { token: second.token });
        assert.deepEqual(
          [lejlaUse.offer.id, lejlaUse.name, lejlaUse.first],
          [once, "Lejla H.", true],
        );
        assert.match(lejlaUse.checkCode, /^[A-HJ-NP-Z2-9]{4}$/);
        assert.deepEqual(await service.passState(lejla.headers, second.id), {
          state: "used",
          checkCode: lejlaUse.checkCode,
          at: lejlaUse.at,
        });
        assert.equal(
          await count("business_offer_redemption WHERE id=$1 AND user_id=$2 AND period='once'", [
            lejlaUse.redemptionId,
            lejla.id,
          ]),
          1,
        );
        assert.equal((await service.counter(baker.headers, once)).offer.usesToday, 1);
        // The pass, the offer by a new pass and the counter code are all used up for her.
        await denied(() => scan(baker, { token: second.token }), 409, "OFFER_ALREADY_USED");
        await denied(() => service.pass(lejla.headers, once), 409, "OFFER_ALREADY_USED");
        await denied(
          async () => service.redeem(lejla.headers, await counterCode(once)),
          409,
          "OFFER_ALREADY_USED",
        );
        assert.equal(await count("business_offer_redemption WHERE offer_id=$1", [once]), 1);
        // She may still say the discount was not honoured, as after a scan of her own.
        assert.deepEqual(await service.dispute(lejla.headers, lejlaUse.redemptionId), {
          disputed: true,
        });
      });

      await t.test(
        "the four digits at this business's till, and the counter code first",
        async () => {
          // Amra scans the counter code of the daily offer herself: no pass for it today.
          const scanned = await service.redeem(amra.headers, await counterCode(daily));
          assert.equal(scanned.offer.id, daily);
          await denied(() => service.pass(amra.headers, daily), 409, "OFFER_USED_THIS_PERIOD");
          // The other offer by its digits: not her first time at this bakery.
          const pass = await take(amra, once);
          await denied(
            () => scan(baker, { businessId: mesnica, code: pass.code }),
            404,
            "OFFER_CODE_INVALID",
          );
          await denied(
            () => scan(butcher, { businessId: pekara, code: pass.code }),
            404,
            "OFFER_CODE_INVALID",
          );
          const wrong = pass.code === "0000" ? "0001" : "0000";
          await denied(
            () => scan(baker, { businessId: pekara, code: wrong }),
            404,
            "OFFER_CODE_INVALID",
          );
          const used = await scan(baker, { businessId: pekara, code: pass.code });
          assert.deepEqual([used.offer.id, used.name, used.first], [once, "Amra K.", false]);
          // A second tap on the same digits: already used, and not counted as a refused code.
          const counted = () =>
            pool
              .query(
                "SELECT COALESCE(sum(count),0)::int AS n FROM auth_attempt_limit WHERE key=$1",
                [`offer-pass-refused:${baker.id}`],
              )
              .then((result) => result.rows[0].n);
          const refusedCount = await counted();
          await denied(
            () => scan(baker, { businessId: pekara, code: pass.code }),
            409,
            "OFFER_ALREADY_USED",
          );
          assert.equal(await counted(), refusedCount);
          // Emir takes a pass, then scans the counter code: the pass is refused afterwards.
          const late = await take(emir, daily);
          await service.redeem(emir.headers, await counterCode(daily));
          await denied(() => scan(baker, { token: late.token }), 409, "OFFER_ALREADY_USED");
          assert.equal(await count("business_offer_redemption WHERE user_id=$1", [emir.id]), 1);
          // The administration may work any till.
          const forAdmin = await take(emir, once);
          assert.equal((await scan(admin, { token: forAdmin.token })).name, "Emir B.");
        },
      );

      await t.test("a pass runs out after two minutes", async () => {
        const pass = await take(selma, once);
        await pool.query(
          "UPDATE business_offer_pass SET expires_at=now() - interval '1 second' WHERE id=$1",
          [pass.id],
        );
        assert.equal((await service.passState(selma.headers, pass.id)).state, "expired");
        await denied(() => scan(baker, { token: pass.token }), 410, "OFFER_CODE_EXPIRED");
        await denied(
          () => scan(baker, { businessId: pekara, code: pass.code }),
          410,
          "OFFER_CODE_EXPIRED",
        );
        // Old passes go: an unused one a day after it ran out, a used one stays with its use.
        await pool.query(
          "UPDATE business_offer_pass SET expires_at=now() - interval '2 days' WHERE id=$1",
          [pass.id],
        );
        const before = await count("business_offer_pass WHERE used_at IS NOT NULL");
        await purgeOfferRedemptions(pool);
        assert.equal(await count("business_offer_pass WHERE id=$1", [pass.id]), 0);
        assert.equal(await count("business_offer_pass WHERE used_at IS NOT NULL"), before);
        assert.ok(before >= 3);
      });

      await t.test("sold out, the daily cap and the bounds on passes and wrong codes", async () => {
        const last = await offer({ title: "Zadnji komad", maxTotal: 1 });
        const forLejla = await take(lejla, last),
          forSelma = await take(selma, last);
        assert.notEqual(forLejla.code, forSelma.code);
        await scan(baker, { token: forLejla.token });
        await denied(() => scan(baker, { token: forSelma.token }), 409, "OFFER_SOLD_OUT");
        await denied(() => service.pass(selma.headers, last), 409, "OFFER_SOLD_OUT");
        assert.deepEqual(await readPublicOffers(pool, { offerId: last }), []);
        await service.end(baker.headers, last);
        await denied(() => service.pass(selma.headers, last), 409, "OFFER_NOT_LIVE");

        // Thirty uses in a day by one account, whichever way they were made.
        await pool.query(
          `INSERT INTO business_offer_redemption(id,offer_id,user_id,period,check_code)
           SELECT gen_random_uuid(),$1,$2,to_char(date '2000-01-01' + n,'YYYY-MM-DD'),'ABCD'
           FROM generate_series(1,30) n`,
          [daily, selma.id],
        );
        const waiting = (
          await pool.query(
            `INSERT INTO business_offer_pass(id,offer_id,business_id,user_id,token_hash,code,expires_at)
             VALUES(gen_random_uuid(),$1,$2,$3,sha256($4::bytea),'9999',now()+interval '2 minutes') RETURNING id`,
            [once, pekara, selma.id, "p.AAAAAAAAAAAAAAAAAAAAAA"],
          )
        ).rows[0].id;
        await denied(() => service.pass(selma.headers, once), 429, "OFFER_DAILY_CAP");
        await denied(
          () => scan(baker, { token: "p.AAAAAAAAAAAAAAAAAAAAAA" }),
          429,
          "OFFER_DAILY_CAP",
        );
        await pool.query("DELETE FROM business_offer_redemption WHERE check_code='ABCD'");
        await pool.query("DELETE FROM business_offer_pass WHERE id=$1", [waiting]);

        // Thirty passes an hour.
        await pool.query(
          `INSERT INTO business_offer_pass(id,offer_id,business_id,user_id,token_hash,code,expires_at,ended_at)
           SELECT gen_random_uuid(),$1,$2,$3,sha256(gen_random_uuid()::text::bytea),'0000',now(),now()
           FROM generate_series(1,30)`,
          [once, pekara, selma.id],
        );
        await denied(() => service.pass(selma.headers, once), 429, "TOO_MANY_REQUESTS");
        await pool.query("DELETE FROM business_offer_pass WHERE user_id=$1", [selma.id]);

        // Twenty refused codes in ten minutes from one account, then nothing is read at all.
        const good = await take(selma, once);
        // Both tills and the member who tried were refused codes above; the window starts afresh.
        assert.equal(await count("auth_attempt_limit WHERE key LIKE 'offer-pass-refused:%'"), 3);
        await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'offer-pass-refused:%'");
        for (let i = 0; i < 20; i++)
          await denied(
            () => scan(butcher, { businessId: mesnica, code: String(i).padStart(4, "0") }),
            404,
            "OFFER_CODE_INVALID",
          );
        await denied(
          () => scan(butcher, { businessId: mesnica, code: "0020" }),
          429,
          "TOO_MANY_REQUESTS",
        );
        await denied(() => scan(butcher, { token: good.token }), 429, "TOO_MANY_REQUESTS");
        // Malformed input and "already used" are not guesses, and another till is not held up.
        assert.equal(await count("auth_attempt_limit WHERE key LIKE 'offer-pass-refused:%'"), 1);
        assert.equal((await scan(baker, { token: good.token })).name, "Selma Ć.");
        await denied(() => scan(baker, { token: good.token }), 409, "OFFER_ALREADY_USED");
        assert.equal(await count("auth_attempt_limit WHERE key LIKE 'offer-pass-refused:%'"), 1);
      });

      await t.test("a saved offer stays listed only while it is live", async () => {
        const kept = await offer({ title: "Burek petkom" }),
          passing = await offer({ title: "Samo danas" });
        for (const body of [{}, { saved: "da" }, { saved: true, extra: 1 }, null])
          await denied(() => service.save(lejla.headers, kept, body), 400, "INVALID_REQUEST");
        await denied(
          () => service.save(lejla.headers, randomUUID(), { saved: true }),
          404,
          "OFFER_NOT_FOUND",
        );
        await denied(
          () => service.save(lejla.headers, "x", { saved: false }),
          404,
          "OFFER_NOT_FOUND",
        );
        assert.deepEqual(await service.save(lejla.headers, passing, { saved: true }), {
          saved: true,
        });
        for (let i = 0; i < 2; i++)
          assert.deepEqual(await service.save(lejla.headers, kept, { saved: true }), {
            saved: true,
          });
        assert.equal(await count("business_offer_saved WHERE user_id=$1", [lejla.id]), 2);
        const list = await service.saved(lejla.headers, 1);
        assert.deepEqual(
          [list.items.map((row) => row.id), list.page, list.hasMore, list.total],
          [[kept, passing], 1, false, 2],
        );
        assert.deepEqual((await service.saved(amra.headers, 1)).items, []);
        assert.deepEqual(await service.saved(lejla.headers, 2), {
          items: [],
          page: 2,
          hasMore: false,
          total: 2,
        });
        // An ended offer leaves the list and cannot be saved, but can be dropped.
        await service.end(baker.headers, passing);
        const after = await service.saved(lejla.headers, 1);
        assert.deepEqual([after.items.map((row) => row.id), after.total], [[kept], 1]);
        await denied(
          () => service.save(amra.headers, passing, { saved: true }),
          404,
          "OFFER_NOT_FOUND",
        );
        assert.deepEqual(await service.save(lejla.headers, passing, { saved: false }), {
          saved: false,
        });
        assert.equal(await count("business_offer_saved WHERE user_id=$1", [lejla.id]), 1);
      });

      await t.test("the data export carries her passes and saved offers", async () => {
        const { createAccountExportService } = await import("../../src/server/account-export.ts");
        const { bookings } = await createAccountExportService(auth, pool).export(lejla.headers, [
          "bookings",
        ]);
        assert.deepEqual(
          bookings.savedOffers.map((row) => [row.business, row.offer]),
          [["Pekara Zrno", "Burek petkom"]],
        );
        const used = bookings.offerPasses.filter((row) => row.usedAt);
        assert.deepEqual(
          used.map((row) => [row.business, row.offer]),
          [
            ["Pekara Zrno", "Svi kolači"],
            ["Pekara Zrno", "Zadnji komad"],
          ],
        );
        assert.equal(used[0].checkCode, lejlaUse.checkCode);
        assert.ok(!JSON.stringify(bookings.offerPasses).includes("p."), "never the token");
        assert.equal(bookings.offers.length, 2);
      });

      await t.test(
        "an erased account and a removed business take passes and saves along",
        async () => {
          await take(amra, daily).catch(() => {});
          await service.save(amra.headers, once, { saved: true });
          assert.ok((await count("business_offer_pass WHERE user_id=$1", [lejla.id])) > 0);
          await pool.query(
            `UPDATE auth_user SET erased_at=now(),approval='suspended',"emailVerified"=false,
           name='Obrisan nalog',email=$2 WHERE id=$1`,
            [lejla.id, `erased-${randomUUID()}@ahibizz.invalid`],
          );
          for (const table of ["business_offer_pass", "business_offer_saved"])
            assert.equal(await count(`${table} WHERE user_id=$1`, [lejla.id]), 0, table);
          assert.ok((await count("business_offer_pass")) > 0, "other people's passes stay");
          assert.equal(await count("business_offer_saved"), 1);
          await pool.query(
            "UPDATE directory_business SET deleted_at=now(),deleted_by=$2,status='archived',archived_at=now() WHERE id=$1",
            [pekara, baker.id],
          );
          assert.equal(await count("business_offer_pass"), 0);
          assert.equal(await count("business_offer_saved"), 0);
        },
      );

      assert.deepEqual(await outside(), baseline);
    } finally {
      if (pool) await pool.end();
      if (created) {
        assert.match(schema, /^ci_offers_[a-f0-9]{20}$/);
        await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
      }
      await administration.end();
    }
  });
}
