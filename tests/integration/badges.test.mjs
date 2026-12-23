import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

// Bedževi djelatnosti (migrations 0114 and 0115) against a real, isolated PostgreSQL schema: what each
// badge is counted from, the daily run (awards, the month of grace, the lost level, once a day),
// the owner's view, the public field, the bell row and the administration's revocation.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated business badges: figures, the daily run and what is shown", {
    timeout: 180000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env),
      suffix = randomBytes(10).toString("hex"),
      schema = `ci_badges_${suffix}`;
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
      assert.ok(migrations.some((row) => row.version === "0114_badge_levels.sql"));
      assert.ok(migrations.some((row) => row.version === "0115_most_visited.sql"));
      await runMigrations({ pool, migrations });
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });

      const { businessBadgeIds, businessBadgeLevel } = await import("../../src/lib/badges.ts");
      const { readBusinessFigures } = await import("../../src/server/badges/figures.ts");
      const { runBadgesDaily } = await import("../../src/server/badges/daily.ts");
      const { createBadgesService } = await import("../../src/server/badges/service.ts");
      const { publicColumns } = await import("../../src/server/directory/read-service.ts");
      const { activityListSql } = await import("../../src/server/account-activity.ts");

      const sessions = new Map();
      const auth = {
        api: { getSession: async ({ headers }) => sessions.get(headers.get("x-fixture")) ?? null },
      };
      const actor = async (name, role = "member") => {
        const id = `badges_${name}_${suffix}`,
          session = { id: `s_${id}`, userId: id, token: `t_${id}` };
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
           VALUES($1,$2,$3,true,$4,'approved')`,
          [id, `${name} Fixture`, `${name}@badges-fixture.invalid`, role],
        );
        await pool.query(
          `INSERT INTO auth_session(id,"expiresAt",token,"userId") VALUES($1,now()+interval '1 hour',$2,$3)`,
          [session.id, session.token, id],
        );
        sessions.set(id, { session, user: { id } });
        return { id, headers: new Headers({ "x-fixture": id, "X-AhiBizz-Account-ID": id }) };
      };
      const [owner, other, admin] = [
        await actor("Owner"),
        await actor("Other"),
        await actor("Admin", "owner"),
      ];
      // A hundred and ten customers: approved members, written in one statement.
      const customer = (n) => `badges_c${n}_${suffix}`;
      await pool.query(
        `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
         SELECT 'badges_c'||g||'_'||$1,'Kupac '||g,'c'||g||'@badges-fixture.invalid',true,'member','approved'
         FROM generate_series(1,110) g`,
        [suffix],
      );
      const category = randomUUID();
      await pool.query(
        "INSERT INTO directory_category(id,name,slug) VALUES($1,'Badges fixture','badges-fixture')",
        [category],
      );
      const business = async (who, title) => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,published_at)
           VALUES($1,$2,$3,$4,'Tuzla','published',now())`,
          [id, who.id, title, category],
        );
        return id;
      };
      const studio = await business(owner, "Studio Sestre"),
        pekara = await business(other, "Pekara Zrno");

      // Every run gets its own moment: noon UTC of a day after today, always past 03:00 in Sarajevo.
      const start = Math.ceil(Date.now() / 86_400_000) * 86_400_000 + 12 * 3_600_000;
      const day = (n) => new Date(start + n * 86_400_000);
      const figures = async (at, id = studio) =>
        (await readBusinessFigures(pool, at, businessBadgeIds, id)).get(id);
      const awards = async (badge = "top_reviews") =>
        (
          await pool.query(
            `SELECT level,(below_since IS NOT NULL) AS below,(lost_at IS NOT NULL) AS lost,
               (seen_at IS NOT NULL) AS seen FROM business_badge WHERE business_id=$1 AND badge=$2
             ORDER BY array_position(ARRAY['bronze','silver','gold'],level),earned_at`,
            [studio, badge],
          )
        ).rows.map(
          (row) =>
            `${row.level}${row.below ? " below" : ""}${row.lost ? " lost" : ""}${row.seen ? " seen" : ""}`,
        );
      const told = async () =>
        (
          await pool.query(
            "SELECT count(*)::integer AS n FROM account_activity WHERE recipient_id=$1 AND kind='badge'",
            [owner.id],
          )
        ).rows[0].n;
      const publicBadges = async () =>
        (
          await pool.query(
            `SELECT ${publicColumns} FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id WHERE b.id=$1`,
            [studio],
          )
        ).rows[0].badges;
      const service = createBadgesService(auth, pool, () => day(0));
      const denied = (run, status, code) =>
        assert.rejects(run, (error) => error.status === status && error.code === code);

      // Reviews by customers from..to, and the till discount that makes each a confirmed one.
      const review = (from, to, rating = 5) =>
        pool.query(
          `INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version)
           SELECT gen_random_uuid(),$1,'badges_c'||g||'_'||$2,$5,'Dobro QA: uredno, brzo i ljubazno, preporuka.',current_date,1
           FROM generate_series($3::integer,$4::integer) g`,
          [studio, suffix, from, to, rating],
        );
      const bought = (from, to) =>
        pool.query(
          `INSERT INTO business_counter_discount(id,business_id,percent,token_hash,expires_at,redeemed_by,redeemed_at,check_code)
           SELECT gen_random_uuid(),$1,10,sha256(convert_to($2||g,'UTF8')),now()+interval '1 minute',
             'badges_c'||g||'_'||$2,now(),'ABCD' FROM generate_series($3::integer,$4::integer) g`,
          [studio, suffix, from, to],
        );
      const hide = (from, to, hidden) =>
        pool.query(
          `UPDATE business_review SET hidden=$4,version=version+1 WHERE business_id=$1 AND hidden<>$4
             AND author_user_id IN (SELECT 'badges_c'||g||'_'||$5 FROM generate_series($2::integer,$3::integer) g)`,
          [studio, from, to, hidden, suffix],
        );

      await t.test(
        "only confirmed members' reviews count, and nothing bought moves a figure",
        async () => {
          await review(1, 10);
          await bought(1, 10);
          // Two members who never were customers, and a guest whose address was confirmed.
          await review(101, 102, 1);
          const guest = randomUUID();
          await pool.query(
            `INSERT INTO business_review(id,business_id,rating,body,visit_date,version,guest_name,guest_email)
           VALUES($1,$2,1,'Dobro QA: uredno, brzo i ljubazno, preporuka.',current_date,1,'Gost Fixture','gost@badges-fixture.invalid')`,
            [guest, studio],
          );
          await pool.query(
            "UPDATE business_review SET guest_confirmed_at=now(),version=version+1 WHERE id=$1",
            [guest],
          );
          const before = await figures(day(0));
          assert.equal(before.reviewCount, 10);
          assert.equal(before.reviewSum, 50);
          // A membership and a paid place change nothing that is counted.
          await pool.query(
            "INSERT INTO account_package(user_id,package,version) VALUES($1,'business',1)",
            [owner.id],
          );
          const scope = (
            await pool.query(
              "INSERT INTO promotion_scope(kind,scope_key) VALUES('category',$1) RETURNING id",
              [category],
            )
          ).rows[0].id;
          await pool.query(
            `INSERT INTO promotion_order(id,business_id,owner_id,kind,scope_id,scope_key,duration_days,
             starts_at,ends_at,amount_bam_minor,amount_eur_minor,payment_reference,status,bank_details)
           VALUES($1,$2,$3,'category',$4,$5,7,now(),now()+interval '7 days',1000,511,$6,'pending','{}')`,
            [
              randomUUID(),
              studio,
              owner.id,
              scope,
              category,
              `AHI-${randomBytes(16).toString("hex")}`,
            ],
          );
          await pool.query("UPDATE directory_business SET is_verified=true WHERE id=$1", [studio]);
          assert.deepEqual(await figures(day(0)), before);
        },
      );

      await t.test(
        "a run awards bronze once, tells the owner once, and a second run that day does nothing",
        async () => {
          // Before 03:00 in Sarajevo (00:30 UTC is 01:30 or 02:30 there) nothing is counted.
          assert.equal(
            await runBadgesDaily(pool, new Date(start - 12 * 3_600_000 + 1_800_000)),
            false,
          );
          assert.deepEqual(await awards(), []);
          assert.equal(await runBadgesDaily(pool, day(0)), true);
          assert.deepEqual(await awards(), ["bronze"]);
          assert.equal(await told(), 1);
          assert.equal(await runBadgesDaily(pool, day(0)), false);
          assert.equal(await runBadgesDaily(pool, new Date(+day(0) + 3_600_000)), false);
          assert.equal(await told(), 1);
          const bell = (
            await pool.query(`${activityListSql} AND a.kind='badge'`, [owner.id])
          ).rows.map((row) => `${row.action} ${row.businessTitle}`);
          assert.deepEqual(bell, ["earned Studio Sestre"]);
          assert.deepEqual(await publicBadges(), [{ id: "top_reviews", level: "bronze" }]);
        },
      );

      await t.test(
        "gold after bronze is one more award, and the owner's view shows it as new",
        async () => {
          await review(11, 100);
          await bought(11, 100);
          assert.equal(await runBadgesDaily(pool, day(1)), true);
          // Silver was passed on the way: it is written, born seen, and told to nobody.
          assert.deepEqual(await awards(), ["bronze", "silver seen", "gold"]);
          assert.equal(await told(), 2);
          const own = await service.own(owner.headers, studio);
          assert.deepEqual(own.business, { id: studio, title: "Studio Sestre" });
          assert.deepEqual(
            own.earned.map(({ id, level, value, atRiskSince }) => ({
              id,
              level,
              value,
              atRiskSince,
            })),
            [
              {
                id: "top_reviews",
                level: "gold",
                value: { average: 5, count: 100 },
                atRiskSince: null,
              },
            ],
          );
          assert.deepEqual(own.unseen, [
            { id: "top_reviews", level: "gold", value: { average: 5, count: 100 } },
          ]);
          // Gold has no next level; every other badge is listed with nothing counted yet, and
          // "Najposjećenija" with its one level.
          assert.deepEqual(own.next, [
            {
              id: "fast_reply",
              level: "bronze",
              percent: 0,
              value: { medianMinutes: null, inquiries: 0 },
            },
            { id: "top_partnerships", level: "bronze", percent: 0, value: { count: 0 } },
            { id: "on_time", level: "bronze", percent: 0, value: { count: 0 } },
            { id: "loved", level: "bronze", percent: 0, value: { count: 0 } },
            {
              id: "most_visited",
              level: "gold",
              percent: 0,
              value: { month: null, visitors: 0, place: null },
            },
          ]);
          assert.deepEqual(own.history, []);
          assert.deepEqual(await publicBadges(), [{ id: "top_reviews", level: "gold" }]);
          assert.deepEqual(await service.seen(owner.headers, studio, {}), { seen: true });
          assert.deepEqual((await service.own(owner.headers, studio)).unseen, []);
          // Somebody else's business is not found, for reading and for marking.
          await denied(() => service.own(other.headers, studio), 404, "NOT_FOUND");
          await denied(() => service.seen(other.headers, studio, {}), 404, "NOT_FOUND");
          await denied(
            () => service.seen(owner.headers, studio, { more: 1 }),
            400,
            "INVALID_REQUEST",
          );
        },
      );

      await t.test(
        "falling under starts the month, coming back clears it, a month later the level is lost",
        async () => {
          await hide(41, 100, true);
          assert.equal(await runBadgesDaily(pool, day(2)), true);
          assert.deepEqual(await awards(), ["bronze seen", "silver seen", "gold below seen"]);
          const risk = (await service.own(owner.headers, studio)).earned[0];
          assert.equal(risk.level, "gold");
          assert.equal(risk.atRiskSince.toISOString(), day(2).toISOString());
          await hide(41, 100, false);
          assert.equal(await runBadgesDaily(pool, day(3)), true);
          assert.deepEqual(await awards(), ["bronze seen", "silver seen", "gold seen"]);
          await hide(41, 100, true);
          assert.equal(await runBadgesDaily(pool, day(4)), true);
          // Counted through a pool that gives a query a quarter of a second, while another
          // process holds the day for one: the count waits for it, and is not cut off.
          const impatient = new Pool({
              ...configuration,
              query_timeout: 250,
              options: `-c search_path=${schema}`,
            }),
            other = await pool.connect();
          try {
            await other.query("BEGIN");
            await other.query("INSERT INTO business_badge_run(day) VALUES($1)", [
              day(20).toISOString().slice(0, 10),
            ]);
            const run = runBadgesDaily(impatient, day(20));
            await new Promise((resolve) => setTimeout(resolve, 1000));
            await other.query("ROLLBACK");
            assert.equal(await run, true);
          } finally {
            other.release();
            await impatient.end();
          }
          assert.deepEqual(await awards(), ["bronze seen", "silver seen", "gold below seen"]);
          assert.deepEqual(await publicBadges(), [{ id: "top_reviews", level: "gold" }]);
          assert.equal(await runBadgesDaily(pool, day(4 + 31)), true);
          // Gold is gone and stays as history; silver was never under its threshold.
          assert.deepEqual(await awards(), ["bronze seen", "silver seen", "gold below lost seen"]);
          const own = await service.own(owner.headers, studio);
          assert.deepEqual(
            own.earned.map(({ id, level }) => ({ id, level })),
            [{ id: "top_reviews", level: "silver" }],
          );
          assert.deepEqual(
            own.history.map(({ id, level, lostAt }) => ({
              id,
              level,
              lostAt: lostAt.toISOString(),
            })),
            [{ id: "top_reviews", level: "gold", lostAt: day(35).toISOString() }],
          );
          assert.equal(own.next[0].id, "top_reviews");
          assert.equal(own.next[0].level, "gold");
          assert.equal(own.next[0].percent, 40);
          assert.deepEqual(await publicBadges(), [{ id: "top_reviews", level: "silver" }]);
          assert.equal(await told(), 2);
        },
      );

      await t.test(
        "a revoked badge is not shown and not awarded until it is restored",
        async () => {
          const revoke = (more) => ({
            action: "revoke",
            businessId: studio,
            badge: "top_reviews",
            reason: "Namještene recenzije.",
            ...more,
          });
          await denied(() => service.adminRevoke(owner.headers, revoke()), 403, "OWNER_REQUIRED");
          await denied(
            () => service.adminRevoke(admin.headers, revoke({ reason: "ne" })),
            400,
            "INVALID_REQUEST",
          );
          await denied(
            () => service.adminRevoke(admin.headers, revoke({ badge: "most_bought" })),
            400,
            "INVALID_REQUEST",
          );
          await denied(
            () => service.adminRevoke(admin.headers, revoke({ badge: "loved" })),
            404,
            "NOT_FOUND",
          );
          await denied(
            () => service.adminRevoke(admin.headers, revoke({ action: "restore" })),
            404,
            "NOT_FOUND",
          );
          assert.deepEqual(await service.adminRevoke(admin.headers, revoke()), {});
          assert.deepEqual(await service.adminRevoke(admin.headers, revoke()), {});
          assert.deepEqual(await publicBadges(), []);
          const own = await service.own(owner.headers, studio);
          assert.deepEqual([own.earned, own.history, own.unseen], [[], [], []]);
          assert.deepEqual(
            (await pool.query(`${activityListSql} AND a.kind='badge'`, [owner.id])).rows,
            [],
          );
          // The figures are back at gold, and the run still writes nothing for the revoked badge.
          await hide(41, 100, false);
          assert.equal(await runBadgesDaily(pool, day(36)), true);
          assert.deepEqual(await awards(), ["bronze seen", "silver seen", "gold below lost seen"]);
          assert.deepEqual(
            await service.adminRevoke(admin.headers, revoke({ action: "restore", reason: null })),
            {},
          );
          assert.deepEqual(await publicBadges(), [{ id: "top_reviews", level: "silver" }]);
          assert.equal(await runBadgesDaily(pool, day(37)), true);
          assert.deepEqual(await awards(), [
            "bronze seen",
            "silver seen",
            "gold below lost seen",
            "gold",
          ]);
          assert.equal(await told(), 3);
        },
      );

      await t.test(
        "Tačan kao sat: a customer's cancellation resets nothing, the owner's does",
        async () => {
          const at = day(40);
          const usluga = randomUUID();
          await pool.query(
            "INSERT INTO booking_service(id,business_id,name,duration_minutes,price_minor) VALUES($1,$2,'Usluga',30,0)",
            [usluga, studio],
          );
          const entry = async (n, status, startsAt) => {
            const id = randomUUID();
            await pool.query(
              `INSERT INTO booking_entry(id,business_id,business_owner_user_id,business_title,customer_user_id,
               created_by_user_id,kind,status,service_id,service_name,duration_minutes,timezone,starts_at,ends_at,client_name)
             VALUES($1,$2,$3,'Studio Sestre',$4,$4,'customer',$5,$7,'Usluga',30,'Europe/Sarajevo',
               $6::timestamptz,$6::timestamptz+interval '30 minutes','Kupac')`,
              [id, studio, owner.id, customer(n), status, startsAt, usluga],
            );
            return id;
          };
          const cancelled = async (n, by, when) => {
            const id = await entry(n, "cancelled", new Date(+at - 86_400_000));
            await pool.query(
              `INSERT INTO booking_entry_event(id,entry_id,actor_user_id,action,previous_status,next_status,
               previous_version,next_version,created_at) VALUES($1,$2,$3,'cancel','confirmed','cancelled',1,2,$4)`,
              [randomUUID(), id, by, when],
            );
          };
          // Twenty-five held, one a day, the last one two days before the count.
          for (let n = 1; n <= 25; n++)
            await entry(n, "completed", new Date(+at - (n + 1) * 86_400_000 - n * 3_600_000));
          assert.equal((await figures(at)).held, 25);
          await cancelled(101, customer(101), new Date(+at - 5 * 86_400_000));
          assert.equal((await figures(at)).held, 25);
          assert.equal(businessBadgeLevel("on_time", await figures(at)), "bronze");
          // The owner cancels a confirmed one ten days back: only what was held after it counts.
          await cancelled(102, owner.id, new Date(+at - 10 * 86_400_000));
          assert.equal((await figures(at)).held, 8);
        },
      );

      await t.test(
        "Brz odgovor, Omiljena and Top saradnje are counted from what people did",
        async () => {
          const at = day(40);
          const ago = (minutes) => new Date(+at - minutes * 60_000);
          // The thread, its two members and its messages stand together or not at all (0009).
          const thread = async (n, asked, answered) => {
            const id = randomUUID(),
              client = await pool.connect();
            const message = async (sender, sequence, at) => {
              await client.query("UPDATE message_thread SET latest_sequence=$2 WHERE id=$1", [
                id,
                sequence,
              ]);
              await client.query(
                "INSERT INTO message_message(id,thread_id,sender_user_id,sequence,body,created_at) VALUES($1,$2,$3,$4,'Upit',$5)",
                [randomUUID(), id, sender, sequence, at],
              );
            };
            try {
              await client.query("BEGIN");
              await client.query(
                `INSERT INTO message_thread(id,kind,left_user_id,right_user_id,business_id,created_by_user_id,latest_sequence)
                 VALUES($1,'business',$2,$3,$4,$2,0)`,
                [id, customer(n), owner.id, studio],
              );
              await client.query(
                "INSERT INTO message_thread_member(thread_id,user_id) VALUES($1,$2),($1,$3)",
                [id, customer(n), owner.id],
              );
              await message(customer(n), 1, asked);
              if (answered) await message(owner.id, 2, answered);
              await client.query("COMMIT");
            } catch (error) {
              await client.query("ROLLBACK");
              throw error;
            } finally {
              client.release();
            }
          };
          // Nine answered in half an hour: under ten inquiries there is no level at all.
          for (let n = 1; n <= 9; n++) await thread(n, ago(3000 + n), ago(2970 + n));
          let counted = await figures(at);
          assert.deepEqual([counted.inquiries, counted.medianMinutes], [9, 30]);
          assert.equal(businessBadgeLevel("fast_reply", counted), null);
          // A tenth, unanswered for two days, counts as 24 h and a minute; a fresh one not yet.
          await thread(10, ago(2880), null);
          await thread(11, ago(60), null);
          // One from before the 30 days is not read.
          await thread(12, ago(31 * 1440), ago(31 * 1440 - 5));
          counted = await figures(at);
          assert.deepEqual([counted.inquiries, counted.medianMinutes], [10, 30]);
          assert.equal(businessBadgeLevel("fast_reply", counted), "gold");

          // Saved by members; the owner's own save is not one.
          await pool.query(
            `INSERT INTO business_favorite(user_id,business_id,saved,version)
           SELECT 'badges_c'||g||'_'||$2,$1,true,1 FROM generate_series(1,50) g`,
            [studio, suffix],
          );
          await pool.query(
            "INSERT INTO business_favorite(user_id,business_id,saved,version) VALUES($1,$2,true,1)",
            [owner.id, studio],
          );
          assert.equal((await figures(at)).saves, 50);

          // A partner's recommendation counts while the partnership is confirmed and the rating shown.
          const partnership = randomUUID();
          await pool.query(
            `INSERT INTO business_partnership(id,buyer_business_id,supplier_business_id,requester_business_id,items,status,confirmed_at)
           VALUES($1,$2,$3,$2,ARRAY['Hljeb'],'confirmed',now())`,
            [partnership, studio, pekara],
          );
          await pool.query(
            `INSERT INTO business_partner_rating(partnership_id,rater_business_id,rated_business_id,quality,
             reliability,delivery,communication,recommends) VALUES($1,$2,$3,5,5,5,5,true)`,
            [partnership, pekara, studio],
          );
          assert.equal((await figures(at)).partners, 1);
          await pool.query(
            "UPDATE business_partner_rating SET hidden=true WHERE partnership_id=$1",
            [partnership],
          );
          assert.equal((await figures(at)).partners, 0);

          // The daily run counts every badge: nothing waits for a later wave.
          assert.equal(await runBadgesDaily(pool, at), true);
          assert.deepEqual(await awards("fast_reply"), ["bronze seen", "silver seen", "gold"]);
          assert.deepEqual(await awards("loved"), ["bronze"]);
          assert.deepEqual(await awards("on_time"), []);
          assert.deepEqual(await publicBadges(), [
            { id: "fast_reply", level: "gold" },
            { id: "top_reviews", level: "gold" },
            { id: "loved", level: "bronze" },
          ]);
        },
      );

      await t.test(
        "Najposjećenija: a member's visit is written once a month, a guest's and the owner's never",
        async () => {
          const { recordView } = await import("../../src/server/views.ts");
          const view = (who) => recordView(pool, { kind: "business", id: studio }, who);
          await pool.query("UPDATE auth_user SET approval='pending' WHERE id=$1", [customer(110)]);
          // Twice by one member, once by another, a guest, a member not approved, the owner.
          assert.deepEqual(
            [
              await view(customer(1)),
              await view(customer(1)),
              await view(customer(2)),
              await view(null),
              await view(customer(110)),
              await view(owner.id),
            ],
            [true, true, true, true, true, false],
          );
          assert.equal(
            (
              await pool.query(
                "SELECT sum(views)::integer AS n FROM business_view_day WHERE business_id=$1",
                [studio],
              )
            ).rows[0].n,
            5,
          );
          assert.deepEqual(
            (
              await pool.query(
                `SELECT user_id AS "user",
                   month=date_trunc('month',now() AT TIME ZONE 'Europe/Sarajevo')::date AS "thisMonth"
                 FROM business_visitor_month WHERE business_id=$1 ORDER BY user_id`,
                [studio],
              )
            ).rows,
            [
              { user: customer(1), thisMonth: true },
              { user: customer(2), thisMonth: true },
            ],
          );
          // Without the table the view is still counted.
          const broken = {
            query: (text, values) =>
              text.includes("business_visitor_month")
                ? Promise.reject(new Error("fixture"))
                : pool.query(text, values),
          };
          assert.equal(
            await recordView(broken, { kind: "business", id: studio }, customer(3)),
            true,
          );
          // Her export names what she opened; an erased account's visits go with it.
          const { createAccountExportService } = await import("../../src/server/account-export.ts");
          const visitor = await actor("Visitor");
          await view(visitor.id);
          const exported = await createAccountExportService(auth, pool).export(visitor.headers, [
            "profile",
          ]);
          assert.deepEqual(
            exported.profile.visitedBusinesses.map((row) => row.business),
            ["Studio Sestre"],
          );
          assert.match(exported.profile.visitedBusinesses[0].month, /^\d{4}-\d{2}$/);
          await pool.query(
            `UPDATE auth_user SET erased_at=now(),approval='suspended',"emailVerified"=false,
             name='Obrisan nalog',email=$2 WHERE id=$1`,
            [visitor.id, `erased-${randomUUID()}@ahibizz.invalid`],
          );
          assert.equal(
            (
              await pool.query(
                "SELECT count(*)::integer AS n FROM business_visitor_month WHERE user_id=$1",
                [visitor.id],
              )
            ).rows[0].n,
            0,
          );
        },
      );

      await t.test(
        "Najposjećenija: the first of last month in town and category holds gold for one month",
        async () => {
          // A moment two calendar months or more after the visits above, and noon of the first
          // day of the month after it.
          const at = day(70);
          const months = (
            await pool.query(
              `SELECT to_char(m - interval '1 month','YYYY-MM') AS last, to_char(m,'YYYY-MM') AS running,
                 (m + interval '1 month 12 hours') AT TIME ZONE 'Europe/Sarajevo' AS next
               FROM date_trunc('month',$1::timestamptz AT TIME ZONE 'Europe/Sarajevo') m`,
              [at],
            )
          ).rows[0];
          const salon = randomUUID();
          await pool.query(
            `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,published_at)
             VALUES($1,$2,'Salon Bašča',$3,' sarajevo','published',now())`,
            [salon, other.id, category],
          );
          await pool.query("UPDATE directory_business SET city='TUZLA ' WHERE id=$1", [pekara]);
          // Members from..to came in the month `back` months before the count.
          const came = (id, from, to, back) =>
            pool.query(
              `INSERT INTO business_visitor_month(business_id,month,user_id)
               SELECT $1,(date_trunc('month',$5::timestamptz AT TIME ZONE 'Europe/Sarajevo')
                 - make_interval(months => $6))::date,'badges_c'||g||'_'||$2
               FROM generate_series($3::integer,$4::integer) g`,
              [id, suffix, from, to, at, back],
            );
          await came(studio, 1, 5, 1);
          await came(pekara, 1, 3, 1);
          await came(salon, 1, 1, 1);
          await came(studio, 1, 2, 0);
          await came(pekara, 1, 8, 0);
          await came(salon, 1, 2, 0);
          // The owner's own row and a member who is not approved (110) are counted nowhere.
          await pool.query(
            `INSERT INTO business_visitor_month(business_id,month,user_id)
             SELECT $1,month,u FROM (SELECT DISTINCT month FROM business_visitor_month
               WHERE business_id=$1 AND user_id=$2) m, unnest($3::text[]) u`,
            [studio, customer(1), [owner.id, customer(110)]],
          );
          const one = async (id) =>
            (await readBusinessFigures(pool, at, businessBadgeIds, id)).get(id);
          const all = await readBusinessFigures(pool, at, ["most_visited"]);
          assert.deepEqual(
            [studio, pekara, salon].map((id) => [all.get(id).visited, all.get(id).visiting]),
            [
              [
                { month: months.last, visitors: 5, place: 1, top: 5 },
                { month: months.running, visitors: 2, place: 2, top: 8 },
              ],
              [
                { month: months.last, visitors: 3, place: 2, top: 5 },
                { month: months.running, visitors: 8, place: 1, top: 8 },
              ],
              // Another town: first there with one visitor.
              [
                { month: months.last, visitors: 1, place: 1, top: 1 },
                { month: months.running, visitors: 2, place: 1, top: 2 },
              ],
            ],
          );
          // Read for one business, the place is still the place among all of them.
          assert.deepEqual((await one(pekara)).visited, all.get(pekara).visited);
          assert.equal(businessBadgeLevel("most_visited", await one(studio)), "gold");
          assert.equal(businessBadgeLevel("most_visited", await one(pekara)), null);

          const before = await told();
          assert.equal(await runBadgesDaily(pool, at), true);
          // Gold alone: no bronze and no silver is written under it.
          assert.deepEqual(await awards("most_visited"), ["gold"]);
          assert.equal(await told(), before + 1);
          assert.ok((await publicBadges()).some((held) => held.id === "most_visited"));
          // The visits of months that are no longer read are gone; the two read months stay.
          assert.deepEqual(
            (
              await pool.query(
                `SELECT DISTINCT to_char(month,'YYYY-MM') AS month FROM business_visitor_month ORDER BY 1`,
              )
            ).rows.map((row) => row.month),
            [months.last, months.running],
          );
          const then = createBadgesService(auth, pool, () => at);
          const mine = await then.own(owner.headers, studio);
          assert.deepEqual(mine.earned.find((held) => held.id === "most_visited").value, {
            month: months.last,
            visitors: 5,
            place: 1,
          });
          assert.equal(
            mine.next.some((ahead) => ahead.id === "most_visited"),
            false,
          );
          assert.deepEqual(
            (await then.own(other.headers, pekara)).next.find(
              (ahead) => ahead.id === "most_visited",
            ),
            {
              id: "most_visited",
              level: "gold",
              percent: 99,
              value: { month: months.running, visitors: 8, place: 1 },
            },
          );
          assert.equal(
            (await then.own(owner.headers, studio)).unseen.some(
              (held) => held.id === "most_visited",
            ),
            true,
          );

          // The month after, the bakery was first: the studio's gold goes that day, with no month
          // of grace, and stays as history. The salon is first again and keeps its one award.
          assert.equal(await runBadgesDaily(pool, months.next), true);
          assert.deepEqual(await awards("most_visited"), ["gold below lost"]);
          assert.equal(
            (await publicBadges()).some((held) => held.id === "most_visited"),
            false,
          );
          assert.equal(await told(), before + 1);
          const held = (
            await pool.query(
              `SELECT b.title,a.value FROM business_badge a JOIN directory_business b ON b.id=a.business_id
               WHERE a.badge='most_visited' AND a.lost_at IS NULL ORDER BY b.title`,
            )
          ).rows;
          assert.deepEqual(held, [
            { title: "Pekara Zrno", value: { month: months.running, visitors: 8, place: 1 } },
            { title: "Salon Bašča", value: { month: months.running, visitors: 2, place: 1 } },
          ]);
          assert.deepEqual(
            (await service.own(owner.headers, studio)).history.map(
              ({ id, level }) => `${id} ${level}`,
            ),
            ["most_visited gold", "top_reviews gold"],
          );
        },
      );

      await t.test("the table takes no badge that is not drawn", async () => {
        await assert.rejects(
          pool.query(
            `INSERT INTO business_badge(id,business_id,badge,level,value) VALUES($1,$2,'most_bought','gold','{}')`,
            [randomUUID(), studio],
          ),
          /business_badge_badge_check/,
        );
      });

      await t.test("a removed business takes its badges and its revocations along", async () => {
        await service.adminRevoke(admin.headers, {
          action: "revoke",
          businessId: studio,
          badge: "loved",
          reason: "Proba brisanja.",
        });
        assert.ok(
          (
            await pool.query(
              "SELECT count(*)::integer AS n FROM business_visitor_month WHERE business_id=$1",
              [studio],
            )
          ).rows[0].n > 0,
        );
        await pool.query(
          "UPDATE directory_business SET deleted_at=now(),deleted_by=$2,status='archived',archived_at=now() WHERE id=$1",
          [studio, admin.id],
        );
        for (const table of [
          "business_badge",
          "business_badge_revocation",
          "business_visitor_month",
        ])
          assert.equal(
            (
              await pool.query(`SELECT count(*)::integer AS n FROM ${table} WHERE business_id=$1`, [
                studio,
              ])
            ).rows[0].n,
            0,
          );
        await denied(() => service.own(owner.headers, studio), 404, "NOT_FOUND");
      });

      assert.deepEqual(await outside(), baseline);
    } finally {
      await pool?.end();
      if (created) await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
      await administration.end();
    }
  });
}
