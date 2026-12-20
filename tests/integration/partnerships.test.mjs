import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

// Saradnje i ocjena partnera (migration 0113) against a real, isolated PostgreSQL schema: the
// proposal and its answers, the bell rows and their push, the bounds, the ratings and what
// counts of them, reporting and hiding, and what a removed business takes along.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated partnerships, partner ratings and their notifications", {
    timeout: 120000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env),
      suffix = randomBytes(10).toString("hex"),
      schema = `ci_partnerships_${suffix}`;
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
      assert.ok(migrations.some((row) => row.version === "0113_partnerships.sql"));
      await runMigrations({ pool, migrations });
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });

      const { createPartnershipsService, readPublicPartners, readPublicPartnerRatings } =
        await import("../../src/server/partnerships/service.ts");
      const { dispatchDuePush } = await import("../../src/server/push/worker.ts");
      const { activityListSql } = await import("../../src/server/account-activity.ts");
      const { businessReviewsProjection } = await import("../../src/server/reviews/projection.ts");

      // Accounts and their sessions are written as rows; the session is read from a header, and
      // the service still checks the account and the session row itself.
      const sessions = new Map();
      const auth = {
        api: { getSession: async ({ headers }) => sessions.get(headers.get("x-fixture")) ?? null },
      };
      const actor = async (name, role = "member") => {
        const id = `partners_${name}_${suffix}`,
          session = { id: `s_${id}`, userId: id, token: `t_${id}` };
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
           VALUES($1,$2,$3,true,$4,'approved')`,
          [id, `${name} Fixture`, `${name}@partners-fixture.invalid`, role],
        );
        await pool.query(
          `INSERT INTO auth_session(id,"expiresAt",token,"userId") VALUES($1,now()+interval '1 hour',$2,$3)`,
          [session.id, session.token, id],
        );
        sessions.set(id, { session, user: { id } });
        return { id, headers: new Headers({ "x-fixture": id, "X-AhiBizz-Account-ID": id }) };
      };
      const [butcher, cook, baker, admin] = [
        await actor("Butcher"),
        await actor("Cook"),
        await actor("Baker"),
        await actor("Admin", "owner"),
      ];
      const category = randomUUID();
      await pool.query(
        "INSERT INTO directory_category(id,name,slug) VALUES($1,'Partners fixture','partners-fixture')",
        [category],
      );
      const business = async (owner, title, status = "published") => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,published_at)
           VALUES($1,$2,$3,$4,'Tuzla',$5,CASE WHEN $5='published' THEN now() END)`,
          [id, owner.id, title, category, status],
        );
        return id;
      };
      const mesnica = await business(butcher, "Mesnica Kamenica"),
        farma = await business(butcher, "Farma Kamenica"),
        nacrt = await business(butcher, "Nacrt", "draft"),
        avlija = await business(cook, "Restoran Avlija"),
        pekara = await business(baker, "Pekara Zrno");
      // Avlija has a logo, so the lists carry it; Mesnica has no picture.
      await pool.query(
        `INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version)
         VALUES($1,'logo',0,'\\x00'::bytea,'image/webp',512,512,(SELECT version FROM directory_business WHERE id=$1))`,
        [avlija],
      );
      const avlijaMedia = {
        logo: { kind: "logo", slot: 0, version: 1, width: 512, height: 512 },
        cover: null,
        gallery: [],
      };
      const noMedia = { logo: null, cover: null, gallery: [] };
      const service = createPartnershipsService(auth, pool);
      const denied = (run, status, code) =>
        assert.rejects(run, (error) => error.status === status && error.code === code);
      const count = async (sql, values = []) =>
        (await pool.query(`SELECT count(*)::integer AS n FROM ${sql}`, values)).rows[0].n;
      // The rows the trigger wrote, and the ones the bell would show now.
      const written = async (recipient) =>
        (
          await pool.query(
            "SELECT action FROM account_activity WHERE recipient_id=$1 AND kind='partnership' ORDER BY version",
            [recipient.id],
          )
        ).rows.map((row) => row.action);
      const bell = async (recipient) =>
        (
          await pool.query(`${activityListSql} AND a.kind='partnership' ORDER BY a.version`, [
            recipient.id,
          ])
        ).rows.map((row) => `${row.action} ${row.businessTitle} / ${row.subjectName}`);
      const reviews = async (id) =>
        (
          await pool.query(
            `SELECT ${businessReviewsProjection("b")} FROM directory_business b WHERE b.id=$1`,
            [id],
          )
        ).rows[0].reviews;
      const items = ["Junetina", "Teletina"];
      const proposal = (partnerBusinessId, role = "buyer") => ({ partnerBusinessId, role, items });
      const backdate = (id) =>
        pool.query(
          `UPDATE business_partnership SET requested_at=requested_at - interval '25 hours',
             reminded_at=reminded_at - interval '25 hours' WHERE id=$1`,
          [id],
        );
      const grades = (more = {}) => ({
        expectedVersion: 0,
        quality: 5,
        reliability: 5,
        delivery: 4,
        communication: 5,
        recommends: true,
        comment: "Uvijek na vrijeme.",
        ...more,
      });
      let partnership;

      await t.test("proposing twice is one row, and only the other side is told", async () => {
        const first = await service.propose(cook.headers, avlija, proposal(mesnica));
        assert.equal(first.created, true);
        partnership = first.id;
        assert.deepEqual(await service.propose(cook.headers, avlija, proposal(mesnica)), {
          id: partnership,
          created: false,
        });
        assert.equal(await count("business_partnership"), 1);
        assert.deepEqual(await written(butcher), ["request"]);
        assert.deepEqual(await written(cook), []);
        assert.deepEqual(await bell(butcher), ["request Mesnica Kamenica / Restoran Avlija"]);
        // The other side cannot open a second row for the pair, in either role.
        for (const role of ["buyer", "supplier"])
          await denied(
            () => service.propose(butcher.headers, mesnica, proposal(avlija, role)),
            409,
            "PARTNERSHIP_EXISTS",
          );
        await denied(
          () => service.propose(butcher.headers, mesnica, proposal(farma)),
          409,
          "SAME_OWNER",
        );
        await denied(
          () => service.propose(butcher.headers, nacrt, proposal(avlija)),
          409,
          "BUSINESS_NOT_PUBLISHED",
        );
        // Somebody else's business, a draft partner and an unknown one are all not found.
        await denied(
          () => service.propose(baker.headers, avlija, proposal(mesnica)),
          404,
          "NOT_FOUND",
        );
        await denied(
          () => service.propose(cook.headers, avlija, proposal(nacrt)),
          404,
          "NOT_FOUND",
        );
        await denied(
          () => service.propose(cook.headers, avlija, proposal(randomUUID())),
          404,
          "NOT_FOUND",
        );
        await denied(
          () => service.propose(cook.headers, avlija, proposal(avlija)),
          400,
          "INVALID_REQUEST",
        );
        await denied(
          () => service.propose(cook.headers, avlija, { ...proposal(pekara), items: [] }),
          400,
          "INVALID_REQUEST",
        );
        await denied(
          () => service.propose(new Headers(), avlija, proposal(mesnica)),
          401,
          "AUTHENTICATION_REQUIRED",
        );

        const mine = await service.own(cook.headers, avlija);
        assert.deepEqual(mine.business, { id: avlija, title: "Restoran Avlija" });
        assert.deepEqual(mine.confirmed, []);
        const { requestedAt, ...row } = mine.waiting[0];
        assert.ok(requestedAt instanceof Date);
        assert.deepEqual(row, {
          id: partnership,
          version: 1,
          status: "pending",
          role: "buyer",
          items,
          since: null,
          requestedByMe: true,
          canRemind: false,
          business: { id: avlija, title: "Restoran Avlija" },
          partner: {
            id: mesnica,
            title: "Mesnica Kamenica",
            categoryId: category,
            city: "Tuzla",
            media: noMedia,
          },
          myRating: null,
        });
        const theirs = (await service.own(butcher.headers, mesnica)).waiting[0];
        assert.deepEqual(theirs.partner.media, avlijaMedia);
        assert.deepEqual(
          (await service.read(butcher.headers, partnership)).partnership.partner.media,
          avlijaMedia,
        );
        assert.deepEqual(
          [theirs.role, theirs.requestedByMe, theirs.partner.id],
          ["supplier", false, avlija],
        );
        assert.equal(
          (await service.read(butcher.headers, partnership)).partnership.id,
          partnership,
        );
        await denied(() => service.read(baker.headers, partnership), 404, "NOT_FOUND");
        await denied(() => service.own(baker.headers, mesnica), 404, "NOT_FOUND");
        // Nothing is public before the other side confirms, and nothing can be rated.
        const open = await readPublicPartners(pool, mesnica);
        assert.deepEqual([open.supplies, open.buysFrom], [[], []]);
        await denied(
          () => service.rate(cook.headers, partnership, grades()),
          409,
          "PARTNERSHIP_NOT_CONFIRMED",
        );
      });

      await t.test("'Podsjeti' waits 24 hours and then is a bell row of its own", async () => {
        const version = { expectedVersion: 1 };
        await denied(
          () => service.remind(cook.headers, partnership, version),
          429,
          "REMIND_TOO_SOON",
        );
        // Only the side that proposed reminds.
        await denied(
          () => service.remind(butcher.headers, partnership, version),
          409,
          "VERSION_CONFLICT",
        );
        await backdate(partnership);
        assert.equal((await service.read(cook.headers, partnership)).partnership.canRemind, true);
        const reminded = await service.remind(cook.headers, partnership, version);
        assert.deepEqual(
          [reminded.partnership.version, reminded.partnership.canRemind],
          [2, false],
        );
        assert.deepEqual(await written(butcher), ["request", "request"]);
        // The bell shows the proposal once, as it stands now.
        assert.deepEqual(await bell(butcher), ["request Mesnica Kamenica / Restoran Avlija"]);
        await denied(
          () => service.remind(cook.headers, partnership, { expectedVersion: 2 }),
          429,
          "REMIND_TOO_SOON",
        );
      });

      await t.test(
        "a decline tells nobody, a block stops a proposal, and a pair has a bound",
        async () => {
          await pool.query("INSERT INTO people_block(actor_id,target_id) VALUES($1,$2)", [
            butcher.id,
            baker.id,
          ]);
          await denied(
            () => service.propose(baker.headers, pekara, proposal(mesnica)),
            404,
            "NOT_FOUND",
          );
          await pool.query("DELETE FROM people_block WHERE actor_id=$1", [butcher.id]);
          for (let round = 1; round <= 3; round++) {
            const { id, created } = await service.propose(baker.headers, pekara, proposal(mesnica));
            assert.equal(created, true);
            if (round === 1) {
              // A reminder between owners who blocked each other is told to nobody.
              await pool.query("INSERT INTO people_block(actor_id,target_id) VALUES($1,$2)", [
                baker.id,
                butcher.id,
              ]);
              await backdate(id);
              await service.remind(baker.headers, id, { expectedVersion: 1 });
              assert.equal(
                await count("account_activity WHERE kind='partnership' AND subject_id=$1", [id]),
                1,
              );
              await pool.query("DELETE FROM people_block WHERE actor_id=$1", [baker.id]);
              // The side that proposed cannot answer its own proposal.
              await denied(
                () => service.decline(baker.headers, id, { expectedVersion: 2 }),
                409,
                "VERSION_CONFLICT",
              );
            }
            const declined = await service.decline(butcher.headers, id, {
              expectedVersion: round === 1 ? 2 : 1,
            });
            assert.equal(declined.partnership.status, "declined");
            // A repeat changes nothing.
            assert.equal(
              (await service.decline(butcher.headers, id, { expectedVersion: 1 })).partnership
                .version,
              declined.partnership.version,
            );
          }
          assert.deepEqual(await written(baker), []);
          assert.deepEqual((await service.own(baker.headers, pekara)).waiting, []);
          assert.equal((await service.own(butcher.headers, mesnica)).waiting.length, 1);
          // The fourth proposal to the same business inside thirty days is refused.
          await denied(
            () => service.propose(baker.headers, pekara, proposal(mesnica)),
            429,
            "TOO_MANY_REQUESTS",
          );
          assert.equal(await count("business_partnership WHERE status='declined'"), 3);
        },
      );

      await t.test(
        "the named side confirms once, and the side that proposed is told once",
        async () => {
          await pool.query(
            `INSERT INTO native_push_device(token,user_id,session_id) VALUES($1,$2,$3)`,
            [`fixture-token-${suffix}-${"x".repeat(32)}`, cook.id, `s_${cook.id}`],
          );
          await denied(
            () => service.confirm(cook.headers, partnership, { expectedVersion: 2 }),
            409,
            "VERSION_CONFLICT",
          );
          await denied(
            () => service.confirm(butcher.headers, partnership, { expectedVersion: 1 }),
            409,
            "VERSION_CONFLICT",
          );
          await denied(
            () => service.confirm(baker.headers, partnership, { expectedVersion: 2 }),
            404,
            "NOT_FOUND",
          );
          const confirmed = await service.confirm(butcher.headers, partnership, {
            expectedVersion: 2,
          });
          assert.equal(confirmed.partnership.status, "confirmed");
          assert.ok(confirmed.partnership.since instanceof Date);
          const again = await service.confirm(butcher.headers, partnership, { expectedVersion: 2 });
          assert.equal(again.partnership.version, 3);
          assert.deepEqual(await written(cook), ["confirm"]);
          assert.deepEqual(await bell(cook), ["confirm Restoran Avlija / Mesnica Kamenica"]);
          // The answered proposal leaves the named side's bell.
          assert.deepEqual(await bell(butcher), []);
          const sent = [];
          await dispatchDuePush(
            pool,
            "fixture@partners-fixture.invalid",
            undefined,
            async (_t, payload) => {
              sent.push(payload.about);
              return "accepted";
            },
          );
          assert.deepEqual(sent, ["partnership"]);

          const own = await service.own(butcher.headers, mesnica);
          assert.deepEqual([own.confirmed.length, own.waiting.length], [1, 0]);
          const shown = await readPublicPartners(pool, mesnica);
          assert.deepEqual(shown.summary, { ratingCount: 0, ratingAverage: null, recommends: 0 });
          assert.equal(shown.supplies.length, 1);
          const { since, ...partner } = shown.supplies[0];
          assert.ok(since instanceof Date);
          assert.deepEqual(partner, {
            id: avlija,
            title: "Restoran Avlija",
            categoryId: category,
            city: "Tuzla",
            media: avlijaMedia,
            items,
          });
          assert.deepEqual(shown.buysFrom, []);
          const other = await readPublicPartners(pool, avlija);
          assert.deepEqual([other.supplies, other.buysFrom.map((row) => row.id)], [[], [mesnica]]);
          await assert.rejects(() => readPublicPartners(pool, nacrt), { code: "NOT_FOUND" });
          await assert.rejects(() => readPublicPartners(pool, "avlija"), { code: "NOT_FOUND" });
        },
      );

      await t.test("each side rates once, and customer reviews never hear of it", async () => {
        assert.deepEqual(await reviews(mesnica), { count: 0, sum: 0 });
        const first = await service.rate(cook.headers, partnership, grades());
        const { expectedVersion: _, ...stored } = grades();
        assert.deepEqual(first.rating, { ...stored, version: 1 });
        await denied(
          () => service.rate(cook.headers, partnership, grades()),
          409,
          "VERSION_CONFLICT",
        );
        await denied(
          () => service.rate(cook.headers, partnership, grades({ expectedVersion: 5 })),
          409,
          "VERSION_CONFLICT",
        );
        const changed = await service.rate(
          cook.headers,
          partnership,
          grades({ expectedVersion: 1, delivery: 3, comment: null }),
        );
        assert.deepEqual(
          [changed.rating.version, changed.rating.delivery, changed.rating.comment],
          [2, 3, null],
        );
        await service.rate(
          butcher.headers,
          partnership,
          grades({ quality: 4, reliability: 4, delivery: 4, communication: 4, recommends: false }),
        );
        await denied(() => service.rate(baker.headers, partnership, grades()), 404, "NOT_FOUND");
        await denied(
          () => service.rate(cook.headers, partnership, grades({ quality: 6 })),
          400,
          "INVALID_REQUEST",
        );
        assert.equal(await count("business_partner_rating"), 2);
        assert.equal(
          (await service.read(cook.headers, partnership)).partnership.myRating.version,
          2,
        );

        // (5+5+3+5)/4 = 4.5 for the butcher, from the restaurant's side only.
        const page = await readPublicPartnerRatings(pool, mesnica, 1);
        assert.deepEqual(page.summary, {
          count: 1,
          average: 4.5,
          recommends: 1,
          quality: 5,
          reliability: 5,
          delivery: 3,
          communication: 5,
        });
        const { at, ...item } = page.items[0];
        assert.ok(at instanceof Date);
        assert.deepEqual(
          [item.business, item.stars, item.recommends, item.comment, page.page, page.hasMore],
          [{ id: avlija, title: "Restoran Avlija", media: avlijaMedia }, 4.5, true, null, 1, false],
        );
        assert.deepEqual((await readPublicPartners(pool, mesnica)).summary, {
          ratingCount: 1,
          ratingAverage: 4.5,
          recommends: 1,
        });
        const theirs = await readPublicPartnerRatings(pool, avlija, 1);
        assert.deepEqual(
          [theirs.summary.count, theirs.summary.average, theirs.summary.recommends],
          [1, 4, 0],
        );
        assert.deepEqual((await readPublicPartnerRatings(pool, mesnica, 2)).items, []);
        // The customers' average is what it was, and no customer review was written.
        assert.deepEqual(await reviews(mesnica), { count: 0, sum: 0 });
        assert.deepEqual(await reviews(avlija), { count: 0, sum: 0 });
        assert.equal(await count("business_review"), 0);
      });

      await t.test(
        "a rating can be reported, hidden and shown again; hidden it does not count",
        async () => {
          const { createSupportRequests } = await import("../../src/server/support-requests.ts");
          const support = createSupportRequests(auth, pool);
          const reference = `${partnership}_${avlija}`;
          await support.submit(
            baker.headers,
            "partner_rating",
            reference.toUpperCase(),
            "Neistina.",
          );
          await denied(
            () =>
              support.submit(
                baker.headers,
                "partner_rating",
                `${partnership}_${pekara}`,
                "Nema je.",
              ),
            404,
            "REPORT_TARGET_UNAVAILABLE",
          );
          const queue = (await support.pending(admin.headers, 0)).requests;
          assert.deepEqual(
            queue.map((row) => [row.subject, row.reference, row.partnerRating]),
            [
              [
                "partner_rating",
                reference,
                {
                  title: "Restoran Avlija → Mesnica Kamenica",
                  text: null,
                  partnershipId: partnership,
                  raterBusinessId: avlija,
                  hidden: false,
                },
              ],
            ],
          );
          const hide = { action: "hide", partnershipId: partnership, raterBusinessId: avlija };
          await denied(() => service.adminHide(cook.headers, hide), 403, "OWNER_REQUIRED");
          await denied(
            () => service.adminHide(admin.headers, { ...hide, raterBusinessId: pekara }),
            404,
            "NOT_FOUND",
          );
          await denied(
            () => service.adminHide(admin.headers, { ...hide, action: "delete" }),
            400,
            "INVALID_REQUEST",
          );
          assert.deepEqual(await service.adminHide(admin.headers, hide), {});
          assert.deepEqual(await service.adminHide(admin.headers, hide), {});
          assert.equal(await count("business_partner_rating"), 2);
          const hidden = await readPublicPartnerRatings(pool, mesnica, 1);
          assert.deepEqual(
            [hidden.summary.count, hidden.summary.average, hidden.items],
            [0, null, []],
          );
          // Its author is told once, and still reads his own rating.
          assert.deepEqual(await written(cook), ["confirm", "hidden"]);
          assert.deepEqual(await bell(cook), [
            "confirm Restoran Avlija / Mesnica Kamenica",
            "hidden Restoran Avlija / Mesnica Kamenica",
          ]);
          assert.equal((await service.read(cook.headers, partnership)).partnership.version, 4);
          // A hidden rating is no longer there to report.
          await denied(
            () => support.submit(butcher.headers, "partner_rating", reference, "Opet."),
            404,
            "REPORT_TARGET_UNAVAILABLE",
          );
          await service.adminHide(admin.headers, { ...hide, action: "restore" });
          assert.equal((await readPublicPartnerRatings(pool, mesnica, 1)).summary.count, 1);
          assert.deepEqual(await written(cook), ["confirm", "hidden"]);
        },
      );

      await t.test("the data export carries a business's partnerships", async () => {
        const { createAccountExportService } = await import("../../src/server/account-export.ts");
        const exported = await createAccountExportService(auth, pool).export(cook.headers, [
          "businesses",
        ]);
        const [row] = exported.businesses[0].partnerships;
        assert.deepEqual(
          [row.partner, row.role, row.items, row.status, row.myRating.delivery],
          ["Mesnica Kamenica", "buyer", items, "confirmed", 3],
        );
      });

      await t.test(
        "an ended partnership leaves the public lists and its ratings stop counting",
        async () => {
          await denied(
            () => service.end(baker.headers, partnership, { expectedVersion: 4 }),
            404,
            "NOT_FOUND",
          );
          await denied(
            () => service.end(cook.headers, partnership, { expectedVersion: 3 }),
            409,
            "VERSION_CONFLICT",
          );
          const ended = await service.end(cook.headers, partnership, { expectedVersion: 4 });
          assert.equal(ended.partnership.status, "ended");
          assert.equal(
            (await service.end(butcher.headers, partnership, { expectedVersion: 4 })).partnership
              .version,
            5,
          );
          const shown = await readPublicPartners(pool, mesnica);
          assert.deepEqual(
            [
              shown.supplies,
              shown.buysFrom,
              shown.summary.ratingCount,
              shown.summary.ratingAverage,
            ],
            [[], [], 0, null],
          );
          assert.equal((await readPublicPartnerRatings(pool, avlija, 1)).summary.count, 0);
          assert.deepEqual((await service.own(cook.headers, avlija)).confirmed, []);
          assert.equal(await count("business_partner_rating"), 2);
          await denied(
            () => service.rate(cook.headers, partnership, grades({ expectedVersion: 2 })),
            409,
            "PARTNERSHIP_NOT_CONFIRMED",
          );
          await denied(
            () => service.confirm(butcher.headers, partnership, { expectedVersion: 5 }),
            409,
            "VERSION_CONFLICT",
          );
          // A new proposal may follow, from either side; the one who proposed may take it back.
          const next = await service.propose(
            butcher.headers,
            mesnica,
            proposal(avlija, "supplier"),
          );
          assert.equal(next.created, true);
          assert.deepEqual(await written(cook), ["request", "confirm", "hidden"]);
          await denied(
            () => service.end(cook.headers, next.id, { expectedVersion: 1 }),
            409,
            "VERSION_CONFLICT",
          );
          assert.equal(
            (await service.end(butcher.headers, next.id, { expectedVersion: 1 })).partnership
              .status,
            "ended",
          );
          const last = await service.propose(cook.headers, avlija, proposal(mesnica));
          await service.confirm(butcher.headers, last.id, { expectedVersion: 1 });
          await service.rate(cook.headers, last.id, grades());
          assert.equal((await readPublicPartners(pool, mesnica)).summary.ratingCount, 1);
        },
      );

      await t.test(
        "a partner the public no longer sees drops out; a removed business takes its rows",
        async () => {
          await pool.query('UPDATE auth_user SET "emailVerified"=false WHERE id=$1', [cook.id]);
          const shown = await readPublicPartners(pool, mesnica);
          assert.deepEqual([shown.supplies, shown.summary.ratingCount], [[], 0]);
          await pool.query('UPDATE auth_user SET "emailVerified"=true WHERE id=$1', [cook.id]);
          assert.equal((await readPublicPartners(pool, mesnica)).supplies.length, 1);

          const other = await service.propose(cook.headers, avlija, proposal(pekara, "supplier"));
          assert.ok((await count("business_partnership")) >= 7);
          await pool.query(
            "UPDATE directory_business SET deleted_at=now(),deleted_by=$2,status='archived',archived_at=now() WHERE id=$1",
            [mesnica, butcher.id],
          );
          assert.equal(
            await count(
              "business_partnership WHERE $1 IN (buyer_business_id,supplier_business_id)",
              [mesnica],
            ),
            0,
          );
          assert.equal(await count("business_partner_rating"), 0);
          assert.deepEqual((await pool.query("SELECT id FROM business_partnership")).rows, [
            { id: other.id },
          ]);
          assert.deepEqual(await bell(cook), []);
        },
      );

      await t.test(
        "an account that came to own both businesses cannot confirm or recommend itself",
        async () => {
          // An ownership transfer after the proposal: the fixture moves the row as the transfer does.
          const [seller, buyer] = [await actor("Seller"), await actor("Buyer")];
          const [shop, mill, farm] = [
            await business(seller, "Shop"),
            await business(buyer, "Mill"),
            await business(buyer, "Farm"),
          ];
          const give = (id) =>
            pool.query("UPDATE directory_business SET owner_user_id=$2 WHERE id=$1", [
              id,
              seller.id,
            ]);
          const pending = await service.propose(seller.headers, shop, proposal(mill));
          await give(mill);
          const one = { expectedVersion: 1 };
          await denied(
            () => service.confirm(seller.headers, pending.id, one),
            409,
            "VERSION_CONFLICT",
          );
          const seen = (await service.read(seller.headers, pending.id)).partnership;
          assert.deepEqual([seen.business.id, seen.requestedByMe], [shop, true]);
          assert.equal(
            (await service.end(seller.headers, pending.id, one)).partnership.status,
            "ended",
          );

          const { id } = await service.propose(seller.headers, shop, proposal(farm));
          await service.confirm(buyer.headers, id, one);
          await service.rate(buyer.headers, id, grades());
          assert.equal((await readPublicPartners(pool, shop)).summary.ratingCount, 1);
          await give(farm);
          await denied(() => service.rate(seller.headers, id, grades()), 409, "SAME_OWNER");
          assert.equal((await readPublicPartners(pool, shop)).summary.ratingCount, 0);
          const { readBusinessFigures } = await import("../../src/server/badges/figures.ts");
          assert.equal(
            (await readBusinessFigures(pool, new Date(), ["top_partnerships"], shop)).get(shop),
            undefined,
          );
        },
      );

      assert.deepEqual(await outside(), baseline);
    } finally {
      if (pool) await pool.end();
      if (created) {
        assert.match(schema, /^ci_partnerships_[a-f0-9]{20}$/);
        await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
      }
      await administration.end();
    }
  });
}
