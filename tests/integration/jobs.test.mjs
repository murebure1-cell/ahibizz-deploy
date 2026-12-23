import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

// Poslovi (migration 0112) against a real, isolated PostgreSQL schema: applications, the owner's
// answer and decline, the bell rows and their push, blocking, bounds and erasure.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated job ads, applications, job profiles and their notifications", {
    timeout: 120000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env),
      suffix = randomBytes(10).toString("hex"),
      schema = `ci_jobs_${suffix}`;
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
      assert.ok(migrations.some((row) => row.version === "0112_jobs.sql"));
      await runMigrations({ pool, migrations });
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });

      const { createJobsService, readPublicJobAds, readPublicJobAd } = await import(
        "../../src/server/jobs/service.ts"
      );
      const { dispatchDuePush } = await import("../../src/server/push/worker.ts");

      // Accounts and their sessions are written as rows; the session is read from a header, and
      // the service still checks the account and the session row itself.
      const sessions = new Map();
      const auth = {
        api: { getSession: async ({ headers }) => sessions.get(headers.get("x-fixture")) ?? null },
      };
      const actor = async (name, role = "member") => {
        const id = `jobs_${name}_${suffix}`,
          session = { id: `s_${id}`, userId: id, token: `t_${id}` };
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
           VALUES($1,$2,$3,true,$4,'approved')`,
          [id, `${name} Fixture`, `${name}@jobs-fixture.invalid`, role],
        );
        await pool.query(
          `INSERT INTO auth_session(id,"expiresAt",token,"userId") VALUES($1,now()+interval '1 hour',$2,$3)`,
          [session.id, session.token, id],
        );
        sessions.set(id, { session, user: { id } });
        return { id, headers: new Headers({ "x-fixture": id, "X-AhiBizz-Account-ID": id }) };
      };
      const [owner, amra, bilal, stranger, admin] = [
        await actor("Owner"),
        await actor("Amra"),
        await actor("Bilal"),
        await actor("Stranger"),
        await actor("Admin", "owner"),
      ];
      const category = randomUUID(),
        business = randomUUID(),
        draft = randomUUID();
      await pool.query(
        "INSERT INTO directory_category(id,name,slug) VALUES($1,'Jobs fixture','jobs-fixture')",
        [category],
      );
      for (const [id, status] of [
        [business, "published"],
        [draft, "draft"],
      ])
        await pool.query(
          `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,published_at)
           VALUES($1,$2,'Pekara Zrno',$3,'Tuzla',$4,CASE WHEN $4='published' THEN now() END)`,
          [id, owner.id, category, status],
        );
      await pool.query(
        `INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version)
         VALUES($1,'cover',0,'\\x00'::bytea,'image/webp',1600,600,(SELECT version FROM directory_business WHERE id=$1))`,
        [business],
      );
      const service = createJobsService(auth, pool);
      const denied = (run, status, code) =>
        assert.rejects(run, (error) => error.status === status && error.code === code);
      const count = async (sql, values = []) =>
        (await pool.query(`SELECT count(*)::integer AS n FROM ${sql}`, values)).rows[0].n;
      const activity = async (recipient) =>
        (
          await pool.query(
            "SELECT action,owner_side AS side,business_id AS business FROM account_activity WHERE recipient_id=$1 AND kind='job' ORDER BY created_at,version",
            [recipient],
          )
        ).rows.map((row) => `${row.action}${row.side ? " owner" : ""}`);
      const input = {
        title: "Pekar / pekarica",
        workTime: "full",
        hoursNote: "od 5 h",
        experience: "none",
        salary: null,
        description: "Rad u jutarnjoj smjeni\nUredan i tačan",
        womenOnly: false,
      };
      const profile = (headline, more = {}) => ({
        expectedVersion: 0,
        visible: true,
        headline,
        city: "Tuzla",
        experience: "3 godine",
        availability: ["full", "now"],
        categoryId: category,
        about: "Radila sam tri godine.",
        ...more,
      });
      let ad;

      await t.test(
        "an owner publishes an ad once per key, on a published business only",
        async () => {
          const key = randomUUID();
          const first = await service.createAd(owner.headers, business, { key, ad: input });
          assert.equal(first.created, true);
          assert.deepEqual(await service.createAd(owner.headers, business, { key, ad: input }), {
            id: first.id,
            created: false,
          });
          ad = first.id;
          await denied(
            () => service.createAd(owner.headers, draft, { key: randomUUID(), ad: input }),
            409,
            "BUSINESS_NOT_PUBLISHED",
          );
          await denied(
            () => service.createAd(amra.headers, business, { key: randomUUID(), ad: input }),
            404,
            "NOT_FOUND",
          );
          await denied(
            () => service.createAd(owner.headers, business, { key, ad: { ...input, title: "x" } }),
            400,
            "INVALID_REQUEST",
          );
          await denied(
            () => service.createAd(new Headers(), business, {}),
            401,
            "AUTHENTICATION_REQUIRED",
          );
          const list = await readPublicJobAds(pool, {
            city: "tuzla",
            workTime: "full",
            womenOnly: null,
            page: null,
          });
          assert.equal(list.items.length, 1);
          assert.equal(list.items[0].business.title, "Pekara Zrno");
          assert.deepEqual(list.items[0].business.reviews, { count: 0, sum: 0 });
          // The business's pictures come with the ad, so the app needs no read per row.
          assert.deepEqual(list.items[0].business.media, {
            logo: null,
            cover: { kind: "cover", slot: 0, version: 1, width: 1600, height: 600 },
            gallery: [],
          });
          assert.equal(
            Math.round((list.items[0].expiresAt - list.items[0].publishedAt) / 86_400_000),
            30,
          );
          const other = { city: null, workTime: null, page: null };
          assert.equal(
            (await readPublicJobAds(pool, { ...other, womenOnly: "1" })).items.length,
            0,
          );
          assert.equal((await readPublicJobAd(pool, ad)).ad.id, ad);
          const mine = await service.businessAds(owner.headers, business);
          assert.equal(mine.ads[0].state, "active");
          assert.deepEqual(mine.ads[0].counts, { new: 0, talking: 0, declined: 0 });
        },
      );

      let application;
      await t.test(
        "applying needs a job profile, is one row a person, and tells the owner",
        async () => {
          await denied(() => service.apply(amra.headers, ad, {}), 409, "JOB_PROFILE_REQUIRED");
          await denied(() => service.apply(owner.headers, ad, {}), 409, "OWN_AD");
          assert.deepEqual(await service.profile(amra.headers), { profile: null });
          const saved = await service.saveProfile(amra.headers, profile("Pekarica"));
          assert.equal(saved.profile.version, 1);
          await denied(
            () => service.saveProfile(amra.headers, profile("Pekarica")),
            409,
            "VERSION_CONFLICT",
          );
          await denied(
            () =>
              service.saveProfile(amra.headers, profile("Pekarica", { categoryId: randomUUID() })),
            400,
            "INVALID_REQUEST",
          );
          const first = await service.apply(amra.headers, ad, {});
          assert.equal(first.created, true);
          assert.equal(first.application.status, "waiting");
          assert.deepEqual(first.application.ad, { id: ad, title: input.title, open: true });
          const again = await service.apply(amra.headers, ad, {});
          assert.equal(again.created, false);
          assert.equal(again.application.id, first.application.id);
          assert.equal(await count("job_application"), 1);
          application = first.application.id;
          assert.deepEqual(await activity(owner.id), ["applied owner"]);
          assert.deepEqual(await service.own(amra.headers, ad), {
            application: first.application,
            saved: false,
            mine: false,
          });
          assert.equal((await service.own(owner.headers, ad)).mine, true);
          const applied = (await service.applications(amra.headers, { page: 1 })).items;
          assert.equal(applied.length, 1);
          assert.equal(applied[0].business.media.cover.version, 1);
          const candidates = await service.candidates(owner.headers, ad, { tab: null, page: 1 });
          assert.equal(candidates.ad.counts.new, 1);
          assert.deepEqual(candidates.items[0].person, {
            userId: amra.id,
            headline: "Pekarica",
            experience: "3 godine",
            city: "Tuzla",
            availability: ["full", "now"],
            about: "Radila sam tri godine.",
            name: "Amra F.",
            photo: null,
          });
          // A suspended applicant is shown to nobody and not counted.
          await pool.query("UPDATE auth_user SET approval='suspended' WHERE id=$1", [amra.id]);
          const without = await service.candidates(owner.headers, ad, { tab: null, page: 1 });
          assert.deepEqual([without.items, without.ad.counts.new], [[], 0]);
          await pool.query("UPDATE auth_user SET approval='approved' WHERE id=$1", [amra.id]);
          // A candidate never reads the list, and nobody else's ad.
          await denied(
            () => service.candidates(amra.headers, ad, { tab: null, page: 1 }),
            404,
            "NOT_FOUND",
          );
        },
      );

      await t.test(
        "withdrawing and applying again is the same row, waiting once more",
        async () => {
          await denied(
            () => service.withdraw(amra.headers, application, { expectedVersion: 9 }),
            409,
            "VERSION_CONFLICT",
          );
          await denied(
            () => service.withdraw(bilal.headers, application, { expectedVersion: 1 }),
            404,
            "NOT_FOUND",
          );
          const gone = await service.withdraw(amra.headers, application, { expectedVersion: 1 });
          assert.equal(gone.application.status, "withdrawn");
          assert.equal(
            (await service.candidates(owner.headers, ad, { tab: "new", page: 1 })).items.length,
            0,
          );
          const back = await service.apply(amra.headers, ad, {});
          assert.equal(back.created, true);
          assert.equal(back.application.id, application);
          assert.equal(back.application.status, "waiting");
          assert.equal(back.application.version, 3);
          assert.deepEqual(await activity(owner.id), ["applied owner", "applied owner"]);
        },
      );

      await t.test(
        "'Piši' opens the conversation past her message policy and tells her once",
        async () => {
          await pool.query(
            "INSERT INTO auth_account_preferences(user_id,message_policy) VALUES($1,'nobody')",
            [amra.id],
          );
          await pool.query(
            `INSERT INTO native_push_device(token,user_id,session_id) VALUES($1,$2,$3)`,
            [`fixture-token-${suffix}-${"x".repeat(32)}`, amra.id, `s_${amra.id}`],
          );
          await denied(
            () => service.talk(amra.headers, application, { expectedVersion: 3 }),
            404,
            "NOT_FOUND",
          );
          await denied(
            () => service.talk(owner.headers, application, { expectedVersion: 1 }),
            409,
            "VERSION_CONFLICT",
          );
          const talk = await service.talk(owner.headers, application, { expectedVersion: 3 });
          assert.equal(talk.application.status, "talking");
          const thread = (
            await pool.query(
              "SELECT kind,created_by_user_id AS by FROM message_thread WHERE id=$1",
              [talk.threadId],
            )
          ).rows[0];
          assert.deepEqual(thread, { kind: "person", by: owner.id });
          assert.equal(await count("message_thread_member WHERE thread_id=$1", [talk.threadId]), 2);
          assert.equal(
            (await pool.query("SELECT message_contact_allowed($1,$2) AS ok", [owner.id, amra.id]))
              .rows[0].ok,
            true,
          );
          // A repeat with the stale version only returns the same conversation.
          const repeat = await service.talk(owner.headers, application, { expectedVersion: 3 });
          assert.equal(repeat.threadId, talk.threadId);
          assert.equal(repeat.application.version, 4);
          assert.equal(await count("message_thread"), 1);
          assert.deepEqual(await activity(amra.id), ["answered"]);
          // The push goes through the queue with the word for jobs.
          const sent = [];
          await dispatchDuePush(
            pool,
            "fixture@jobs-fixture.invalid",
            undefined,
            async (_t, payload) => {
              sent.push(payload.about);
              return "accepted";
            },
          );
          assert.deepEqual(sent, ["job"]);
        },
      );

      await t.test("a decline tells the applicant; a blocked pair is told nothing", async () => {
        const declined = await service.decline(owner.headers, application, { expectedVersion: 4 });
        assert.equal(declined.application.status, "declined");
        assert.deepEqual(await activity(amra.id), ["answered", "declined"]);
        assert.equal(
          (await service.decline(owner.headers, application, { expectedVersion: 4 })).application
            .version,
          5,
        );
        await denied(
          () => service.talk(owner.headers, application, { expectedVersion: 5 }),
          409,
          "APPLICATION_CLOSED",
        );
        // A declined application is not sent again.
        assert.equal((await service.apply(amra.headers, ad, {})).created, false);

        await service.saveProfile(bilal.headers, profile("Pekar"));
        const his = (await service.apply(bilal.headers, ad, {})).application;
        await pool.query("INSERT INTO people_block(actor_id,target_id) VALUES($1,$2)", [
          owner.id,
          bilal.id,
        ]);
        assert.equal(
          (await service.candidates(owner.headers, ad, { tab: "new", page: 1 })).items.length,
          0,
        );
        await denied(
          () => service.talk(owner.headers, his.id, { expectedVersion: 1 }),
          403,
          "CONTACT_BLOCKED",
        );
        await service.decline(owner.headers, his.id, { expectedVersion: 1 });
        assert.deepEqual(await activity(bilal.id), []);
        await service.saveProfile(stranger.headers, profile("Prodavač"));
        await pool.query("INSERT INTO people_block(actor_id,target_id) VALUES($1,$2)", [
          stranger.id,
          owner.id,
        ]);
        await denied(() => service.apply(stranger.headers, ad, {}), 404, "NOT_FOUND");
      });

      await t.test(
        "'Tražim posao' lists visible profiles, never the caller or a blocked pair",
        async () => {
          const names = async (headers, query = {}) =>
            (
              await service.people(headers, {
                city: null,
                now: null,
                categoryId: null,
                page: 1,
                ...query,
              })
            ).items.map((row) => row.headline);
          assert.deepEqual((await names(owner.headers)).sort(), ["Pekarica"]);
          assert.deepEqual((await names(amra.headers)).sort(), ["Pekar", "Prodavač"]);
          assert.deepEqual(await names(amra.headers, { city: "Zenica" }), []);
          assert.deepEqual(
            (await names(admin.headers, { now: "1", categoryId: category })).length,
            3,
          );
          const hidden = await service.saveProfile(amra.headers, {
            ...profile("Pekarica"),
            expectedVersion: 1,
            visible: false,
          });
          assert.equal(hidden.profile.version, 2);
          assert.deepEqual(await names(owner.headers), []);
          // Her application still shows her profile to the employer she applied to.
          assert.equal(
            (await service.candidates(owner.headers, ad, { tab: "declined", page: 1 })).items[0]
              .person.headline,
            "Pekarica",
          );
        },
      );

      await t.test("saving, editing, closing, expiry and the bound on active ads", async () => {
        assert.deepEqual(await service.save(amra.headers, ad, { saved: true }), { saved: true });
        assert.deepEqual(await service.save(amra.headers, ad, { saved: true }), { saved: true });
        assert.equal((await service.saved(amra.headers, { page: 1 })).items.length, 1);
        await denied(
          () => service.save(amra.headers, randomUUID(), { saved: true }),
          404,
          "NOT_FOUND",
        );
        await denied(
          () => service.editAd(owner.headers, ad, { expectedVersion: 7, ad: input }),
          409,
          "VERSION_CONFLICT",
        );
        const edited = await service.editAd(owner.headers, ad, {
          expectedVersion: 1,
          ad: { ...input, womenOnly: true },
        });
        assert.equal(edited.ad.version, 2);
        assert.equal(edited.ad.womenOnly, true);
        assert.deepEqual(edited.ad.counts, { new: 0, talking: 0, declined: 1 });

        // An ad past its last day leaves the public lists and takes no application.
        const old = (
          await service.createAd(owner.headers, business, { key: randomUUID(), ad: input })
        ).id;
        await pool.query(
          "UPDATE job_ad SET published_at=now()-interval '31 days',expires_at=now()-interval '1 day' WHERE id=$1",
          [old],
        );
        const all = { city: null, workTime: null, womenOnly: null, page: null };
        assert.deepEqual(
          (await readPublicJobAds(pool, all)).items.map((row) => row.id),
          [ad],
        );
        await denied(() => readPublicJobAd(pool, old), 404, "NOT_FOUND");
        await denied(() => service.apply(admin.headers, old, {}), 409, "JOB_AD_CLOSED");
        await denied(
          () => service.editAd(owner.headers, old, { expectedVersion: 1, ad: input }),
          409,
          "JOB_AD_CLOSED",
        );
        assert.equal(
          (await service.businessAds(owner.headers, business)).ads.find((row) => row.id === old)
            .state,
          "expired",
        );

        for (let made = 1; made < 10; made++)
          await service.createAd(owner.headers, business, { key: randomUUID(), ad: input });
        await denied(
          () => service.createAd(owner.headers, business, { key: randomUUID(), ad: input }),
          429,
          "JOB_AD_LIMIT",
        );
        assert.deepEqual(await service.closeAd(owner.headers, ad, { expectedVersion: 2 }), {
          closed: true,
        });
        assert.deepEqual(await service.closeAd(owner.headers, ad, { expectedVersion: 2 }), {
          closed: true,
        });
        await denied(() => readPublicJobAd(pool, ad), 404, "NOT_FOUND");
        assert.equal((await service.saved(amra.headers, { page: 1 })).items.length, 0);
        // She still reads her application to the closed ad.
        assert.equal((await service.own(amra.headers, ad)).application.ad.open, false);
        assert.equal(
          (await service.createAd(owner.headers, business, { key: randomUUID(), ad: input }))
            .created,
          true,
        );
      });

      await t.test(
        "the administration hides an ad and its owner is told; nothing is deleted",
        async () => {
          const shown = (
            await readPublicJobAds(pool, {
              city: null,
              workTime: null,
              womenOnly: null,
              page: null,
            })
          ).items[0].id;
          await denied(
            () => service.adminHide(owner.headers, { action: "hide", adId: shown }),
            403,
            "OWNER_REQUIRED",
          );
          await denied(
            () => service.adminHide(admin.headers, { action: "hide", adId: randomUUID() }),
            404,
            "NOT_FOUND",
          );
          const before = await count("job_ad");
          assert.deepEqual(
            await service.adminHide(admin.headers, { action: "hide", adId: shown }),
            {},
          );
          assert.deepEqual(
            await service.adminHide(admin.headers, { action: "hide", adId: shown }),
            {},
          );
          await denied(() => readPublicJobAd(pool, shown), 404, "NOT_FOUND");
          assert.equal(
            (await activity(owner.id)).filter((row) => row === "hidden owner").length,
            1,
          );
          await service.adminHide(admin.headers, { action: "restore", adId: shown });
          assert.equal((await readPublicJobAd(pool, shown)).ad.id, shown);
          assert.equal(await count("job_ad"), before);
        },
      );

      await t.test(
        "an ad and a job profile can be reported, and the queue shows what was written",
        async () => {
          const { createSupportRequests } = await import("../../src/server/support-requests.ts");
          const support = createSupportRequests(auth, pool);
          const shown = (
            await readPublicJobAds(pool, {
              city: null,
              workTime: null,
              womenOnly: null,
              page: null,
            })
          ).items[0].id;
          await support.submit(amra.headers, "job_ad", shown, "Lažan oglas.");
          await support.submit(owner.headers, "job_profile", amra.id, "Neprimjeren profil.");
          await denied(
            () => support.submit(amra.headers, "job_ad", randomUUID(), "Nema ga."),
            404,
            "REPORT_TARGET_UNAVAILABLE",
          );
          // A hidden profile of someone who never applied to the reporter is not his to report.
          await denied(
            () => support.submit(bilal.headers, "job_profile", amra.id, "Ne vidim ga."),
            404,
            "REPORT_TARGET_UNAVAILABLE",
          );
          const queue = (await support.pending(admin.headers, 0)).requests;
          assert.deepEqual(
            queue.map((row) => [row.subject, row.job]),
            [
              // The newest first.
              [
                "job_profile",
                {
                  title: "Pekarica · Tuzla",
                  text: "Radila sam tri godine.",
                  adId: null,
                  hidden: false,
                },
              ],
              [
                "job_ad",
                {
                  title: `Pekara Zrno · ${input.title}`,
                  text: input.description,
                  adId: shown,
                  hidden: false,
                },
              ],
            ],
          );
        },
      );

      await t.test(
        "erasing an account or removing a business takes its job rows along",
        async () => {
          assert.equal(await count("job_profile WHERE user_id=$1", [amra.id]), 1);
          assert.equal(await count("job_application WHERE user_id=$1", [amra.id]), 1);
          await service.save(
            amra.headers,
            (
              await readPublicJobAds(pool, {
                city: null,
                workTime: null,
                womenOnly: null,
                page: null,
              })
            ).items[0].id,
            { saved: true },
          );
          await pool.query(
            `UPDATE auth_user SET erased_at=now(),approval='suspended',"emailVerified"=false,
             name='Obrisan nalog',email=$2 WHERE id=$1`,
            [amra.id, `erased-${randomUUID()}@ahibizz.invalid`],
          );
          for (const table of ["job_profile", "job_application", "job_ad_saved"])
            assert.equal(await count(`${table} WHERE user_id=$1`, [amra.id]), 0, table);
          assert.ok((await count("job_application")) > 0, "other people's applications stay");
          assert.ok((await count("job_ad WHERE business_id=$1", [business])) > 0);
          await pool.query(
            "UPDATE directory_business SET deleted_at=now(),deleted_by=$2,status='archived',archived_at=now() WHERE id=$1",
            [business, owner.id],
          );
          assert.equal(await count("job_ad"), 0);
          assert.equal(await count("job_application"), 0);
        },
      );

      assert.deepEqual(await outside(), baseline);
    } finally {
      if (pool) await pool.end();
      if (created) {
        assert.match(schema, /^ci_jobs_[a-f0-9]{20}$/);
        await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
      }
      await administration.end();
    }
  });
}
