import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

// Prijedlozi (migration 0139) against a real, isolated PostgreSQL schema: whom each of the four is
// for, the measure that keeps them from being spam, the switches, the push and what erasure takes.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated suggestions: who hears what, and how rarely", {
    timeout: 120000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env),
      suffix = randomBytes(10).toString("hex"),
      schema = `ci_suggestions_${suffix}`;
    const { Pool } = await import("pg"),
      administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool,
      created = false;
    try {
      await administration.query(`CREATE SCHEMA "${schema}"`);
      created = true;
      pool = new Pool({ ...configuration, max: 4, options: `-c search_path=${schema}` });
      pool.on("error", () => {});
      await runMigrations({ pool, migrations: await loadMigrations() });
      const { suggest } = await import("../../src/server/suggestions.ts");
      const { activityPage } = await import("../../src/server/account-activity.ts");
      const { pushNotice } = await import("../../src/server/push/worker.ts");

      let made = 0;
      const person = async (city) => {
        const id = `sug_${made++}_${suffix}`;
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval) VALUES($1,$1,$2,true,'member','approved')`,
          [id, `${id}@suggestions-fixture.invalid`],
        );
        if (city)
          await pool.query("INSERT INTO personal_profile(user_id,city,version) VALUES($1,$2,1)", [
            id,
            city,
          ]);
        return id;
      };
      const category = async (name) => {
        const id = randomUUID();
        await pool.query("INSERT INTO directory_category(id,name,slug) VALUES($1,$2,$3)", [
          id,
          name,
          `sug-${made++}`,
        ]);
        return id;
      };
      const transport = await category("Transport i logistika"),
        food = await category("Ugostiteljski objekti");
      const owner = await person(null);
      const business = async (title, kind, city, lat, lon, daysAgo, by = owner) => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,latitude,longitude,status,created_at,published_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,'published',now()-$8*interval '1 day',now()-$8*interval '1 day')`,
          [id, by, title, kind, city, lat, lon, daysAgo],
        );
        return id;
      };
      const prevoz = await business("Prevoz Tuzla", transport, "Tuzla", 44.54, 18.67, 40);
      await business("Prevoz Živinice", transport, "Živinice", 44.45, 18.65, 2);
      await business("Prevoz Lukavac", transport, "Lukavac", 44.54, 18.53, 40);
      await business("Kafana Sarajevo", food, "Sarajevo", 43.86, 18.41, 2);
      const save = (user, id) =>
        pool.query(
          "INSERT INTO business_favorite(user_id,business_id,saved,version) VALUES($1,$2,true,1)",
          [user, id],
        );
      const rows = async (user) => (await activityPage(pool, user, 1)).items;
      const said = async (user) => (await rows(user)).map(pushNotice);
      const older = (user, days) =>
        Promise.all([
          pool.query(
            "UPDATE account_activity SET created_at=created_at-$2*interval '1 day' WHERE recipient_id=$1",
            [user, days],
          ),
          pool.query("UPDATE account_suggestion SET day=day-$2::integer WHERE recipient_id=$1", [
            user,
            days,
          ]),
        ]);

      const amra = await person("tuzla"),
        bakir = await person(null),
        vienna = await person("Beč"),
        off = await person("Tuzla");
      await pool.query(
        `INSERT INTO auth_account_preferences(user_id,appearance,push_news,push_services,push_saved,push_week)
         VALUES($1,'dark',false,false,false,false)`,
        [off],
      );

      await t.test(
        "new businesses: the town and around it, once a day, never one's own",
        async () => {
          await suggest(pool, "new");
          assert.deepEqual(await said(amra), [
            { title: "Novi na AhiBizzu", text: "tuzla i okolina: 1 nova djelatnost ove sedmice." },
          ]);
          // Two new ones in all: too few to tell somebody without a town. The owner's are her own.
          for (const id of [bakir, vienna, off, owner]) assert.deepEqual(await said(id), []);
          await suggest(pool, "new");
          assert.equal((await rows(amra)).length, 1);
          await business("Kafana Zenica", food, "Zenica", 44.2, 17.9, 1);
          await suggest(pool, "new");
          assert.deepEqual(await said(bakir), [
            { title: "Novi na AhiBizzu", text: "3 nove djelatnosti ove sedmice." },
          ]);
          assert.deepEqual(await said(vienna), [], "a town with nothing nearby hears nothing");
        },
      );

      await t.test(
        "a service: three nearby, not on the same day, not twice in fourteen",
        async () => {
          await suggest(pool, "service");
          assert.equal((await rows(amra)).length, 1, "one a day");
          await older(amra, 1);
          await suggest(pool, "service");
          const [row] = await rows(amra);
          assert.deepEqual(pushNotice(row), {
            title: "Tražiš transport?",
            text: "Transport i logistika: 3 djelatnosti u tvojoj blizini.",
          });
          assert.equal(row.categoryId, transport);
          await older(amra, 13);
          await suggest(pool, "service");
          assert.equal((await rows(amra)).length, 2);
          await older(amra, 1);
          await suggest(pool, "service");
          assert.equal((await rows(amra)).length, 2, "the same category waits ninety days");
          assert.deepEqual(await said(off), []);
        },
      );

      await t.test("a saved business's reel, and an offer's switch", async () => {
        const cema = await person(null);
        for (const id of [cema, off]) await save(id, prevoz);
        await pool.query(
          `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,has_poster,reviewed_at,published_at)
           VALUES($1,$2,$3,'Clip','published',32,3000,false,now(),now())`,
          [randomUUID(), prevoz, owner],
        );
        await suggest(pool, "saved");
        assert.deepEqual(await said(cema), [
          { title: "Novi reel", text: "Pogledaj ga dok traje: Prevoz Tuzla." },
        ]);
        assert.deepEqual(await said(off), []);
        await older(cema, 2);
        await suggest(pool, "saved");
        assert.equal((await rows(cema)).length, 1, "one business once in seven days");
      });

      await t.test("the owner's week: from five views on, seven days with today", async () => {
        const day = (id, back, views) =>
          pool.query(
            "INSERT INTO business_view_day(business_id,day,views) VALUES($1,(now() AT TIME ZONE 'Europe/Sarajevo')::date-$2::integer,$3)",
            [id, back, views],
          );
        await day(prevoz, 7, 90);
        await day(prevoz, 0, 4);
        await suggest(pool, "week");
        assert.deepEqual(await said(owner), []);
        await day(prevoz, 2, 44);
        await pool.query(
          "INSERT INTO business_touch_day(business_id,day,kind,touches) VALUES($1,(now() AT TIME ZONE 'Europe/Sarajevo')::date-1,'call',6)",
          [prevoz],
        );
        await suggest(pool, "week");
        assert.deepEqual(await said(owner), [
          { title: "Tvoja sedmica", text: "Prevoz Tuzla: 48 pregleda i 6 poziva." },
        ]);
      });

      await t.test("three in seven days; three unopened, one in fourteen", async () => {
        const dino = await person("Tuzla");
        const heard = (back, read) =>
          pool.query(
            `INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,created_at,read_at)
             VALUES($1,'offer',$2,1,'published',$3,now()-$4*interval '1 day',CASE WHEN $5 THEN now() END)`,
            [dino, randomUUID(), prevoz, back, read],
          );
        const tries = async () => {
          await suggest(pool, "new");
          return (
            await pool.query(
              "SELECT count(*)::integer AS n FROM account_suggestion WHERE recipient_id=$1",
              [dino],
            )
          ).rows[0].n;
        };
        for (const back of [1, 3, 5]) await heard(back, true);
        assert.equal(await tries(), 0, "a fourth in seven days");
        await older(dino, 6);
        await pool.query("UPDATE account_activity SET read_at=NULL WHERE recipient_id=$1", [dino]);
        assert.equal(await tries(), 0, "the last three were left unopened");
        await pool.query(
          "UPDATE account_activity SET read_at=now() WHERE id=(SELECT id FROM account_activity WHERE recipient_id=$1 ORDER BY created_at DESC LIMIT 1)",
          [dino],
        );
        assert.equal(await tries(), 1, "one was opened: they go on");
      });

      await t.test(
        "the push follows the row; a saved business's offer asks its own switch",
        async () => {
          const ema = await person(null);
          await pool.query(
            `INSERT INTO auth_session(id,"expiresAt",token,"userId") VALUES($1,now()+interval '1 hour',$1,$2)`,
            [`s_${ema}`, ema],
          );
          await pool.query(
            "INSERT INTO native_push_device(id,user_id,session_id,token) VALUES($1,$2,$3,$4)",
            [randomUUID(), ema, `s_${ema}`, `token-${"x".repeat(60)}`],
          );
          const queued = async (choices) => {
            await pool.query("DELETE FROM auth_account_preferences WHERE user_id=$1", [ema]);
            await pool.query(
              "INSERT INTO auth_account_preferences(user_id,appearance,push_offers,push_saved) VALUES($1,'dark',$2,$3)",
              [ema, ...choices],
            );
            const { rows: made } = await pool.query(
              `INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id)
             VALUES($1,'offer',$2,1,'published',$3) RETURNING id`,
              [ema, randomUUID(), prevoz],
            );
            return (
              await pool.query("SELECT 1 FROM push_delivery WHERE activity_id=$1", [made[0].id])
            ).rows.length;
          };
          assert.deepEqual([await queued([true, false]), await queued([false, true])], [1, 0]);
          await save(ema, prevoz);
          assert.deepEqual([await queued([true, false]), await queued([false, true])], [0, 1]);
        },
      );

      await t.test("an erased account leaves no suggestion", async () => {
        await pool.query(
          `UPDATE auth_user SET erased_at=now(),approval='suspended',"emailVerified"=false,name='Obrisan nalog',
             email='erased-'||$2::text||'@ahibizz.invalid' WHERE id=$1`,
          [bakir, randomUUID()],
        );
        const { rows: left } = await pool.query(
          "SELECT 1 FROM account_suggestion WHERE recipient_id=$1",
          [bakir],
        );
        assert.equal(left.length, 0);
      });
    } finally {
      await pool?.end();
      if (created) await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
      await administration.end();
    }
  });
}
