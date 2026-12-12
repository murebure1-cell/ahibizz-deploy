import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readAdminDecisionRows } from "../../src/server/admin-decisions.ts";

export async function testDirectoryRemoval(
  t,
  { pool, directoryRequest, owner, member, other, categoryId },
) {
  async function fixture() {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO directory_business (id,owner_user_id,title,category_id,status,package_access)
       VALUES($1,$2,'Uklanjanje QA',$3,'published','first_year')`,
      [id, member.user.id, categoryId],
    );
    return id;
  }
  function remove(id, actor = member, expectedVersion = 1) {
    return directoryRequest("DELETE", `/api/directory/mine/${id}`, {
      actor,
      body: { expectedVersion },
    });
  }
  async function blocked(id, code) {
    assert.deepEqual(await remove(id), { status: 409, data: { code } });
    assert.equal(
      (await directoryRequest("GET", `/api/directory/mine/${id}`, { actor: member })).status,
      200,
    );
  }

  await t.test(
    "permanent removal checks actor and version, disappears from every list, cannot be recovered",
    async () => {
      const id = await fixture();
      assert.equal((await remove(id, other)).status, 404);
      assert.equal((await remove(id, member, 9)).data.code, "VERSION_CONFLICT");
      assert.equal(
        (
          await directoryRequest("DELETE", `/api/directory/mine/${id}`, {
            actor: member,
            body: { expectedVersion: 1 },
            origin: "https://other.invalid",
          })
        ).status,
        403,
      );
      const results = await Promise.all([remove(id), remove(id)]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 404]);
      assert.deepEqual(results.find((r) => r.status === 200).data, { deleted: true });
      for (const [route, actor] of [
        [`/api/directory/mine/${id}`, member],
        [`/api/directory/mine/${id}`, owner],
        [`/api/directory/businesses/${id}`, null],
      ]) {
        assert.equal((await directoryRequest("GET", route, { actor })).status, 404);
      }
      for (const [route, actor] of [
        ["/api/directory/mine?status=archived&q=Uklanjanje", member],
        ["/api/directory/admin?status=archived&q=Uklanjanje", owner],
        ["/api/directory/review?q=Uklanjanje", owner],
        ["/api/directory/businesses?q=Uklanjanje", null],
      ]) {
        const result = await directoryRequest("GET", route, { actor });
        assert.equal(result.status, 200);
        assert.ok(!result.data.items.some((row) => row.id === id));
      }
      assert.equal(
        (
          await directoryRequest("POST", `/api/directory/mine/${id}/recover`, {
            actor: owner,
            body: { expectedVersion: 2 },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await directoryRequest("PATCH", `/api/directory/mine/${id}`, {
            actor: owner,
            body: { expectedVersion: 2, title: "Novo ime" },
          })
        ).status,
        404,
      );
      const tombstone = (
        await pool.query(
          "SELECT status,package_access,version,deleted_at,deleted_by FROM directory_business WHERE id=$1",
          [id],
        )
      ).rows[0];
      assert.equal(tombstone.version, 2);
      assert.equal(tombstone.status, "archived");
      assert.equal(tombstone.package_access, "first_year");
      assert.equal(tombstone.deleted_by, member.user.id);
      assert.ok(tombstone.deleted_at);
      await assert.rejects(
        pool.query("UPDATE directory_business SET deleted_at=NULL,deleted_by=NULL WHERE id=$1", [
          id,
        ]),
        (err) => err.code === "23514",
      );
      const managed = await fixture();
      assert.equal((await remove(managed, owner)).status, 200);
      assert.equal(
        (await pool.query("SELECT deleted_by FROM directory_business WHERE id=$1", [managed]))
          .rows[0].deleted_by,
        owner.user.id,
      );
    },
  );

  await t.test(
    "deleting one business erases its own photos and Reels but keeps the account and other people's records",
    async () => {
      const id = await fixture();
      await pool.query(
        `UPDATE directory_business SET description='Opis QA',contact_phone='+38761000000',
          address_line='Ulica QA 1',city='Tuzla',country_code='BA',latitude=44.5,longitude=18.6 WHERE id=$1`,
        [id],
      );
      await pool.query(
        `INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version)
         VALUES($1,'logo',0,'\\x01'::bytea,'image/webp',512,512,1)`,
        [id],
      );
      const reel = randomUUID();
      await pool.query(
        `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,
          has_poster,reviewed_at,published_at) VALUES($1,$2,$3,'QA','published',32,3000,true,now(),now())`,
        [reel, id, member.user.id],
      );
      await pool.query(
        "INSERT INTO business_reel_part(reel_id,part_index,bytes) VALUES($1,-1,'\\x01'::bytea),($1,0,'\\x02'::bytea)",
        [reel],
      );
      // A Reel sent back a day ago stands in Odluke for 14 days, but not once its business is gone.
      const returned = randomUUID();
      await pool.query(
        `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,
          has_poster,reviewed_at,review_reason) VALUES($1,$2,$3,'QA vraćen','rejected',32,3000,false,now()-interval '1 day','Razlog QA')`,
        [returned, id, member.user.id],
      );
      const onBoard = async () =>
        (await readAdminDecisionRows(pool)).rows.some(
          (row) => row.kind === "reel" && row.id === returned,
        );
      assert.equal(await onBoard(), true);
      const review = randomUUID();
      await pool.query(
        "INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version) VALUES($1,$2,$3,5,'Dobro QA: uredno, brzo i ljubazno, preporuka.',current_date,1)",
        [review, id, other.user.id],
      );
      // Staff names are the business's own content, and the owner's "Vodi sestra" goes with it.
      await pool.query(
        `INSERT INTO booking_staff(id,business_id,name,title,woman,position)
         VALUES($1,$3,'Lana QA','Frizerka',true,0),($2,$3,'Damir QA',NULL,false,1)`,
        [randomUUID(), randomUUID(), id],
      );
      await pool.query("UPDATE directory_business SET sister_led=true WHERE id=$1", [id]);
      assert.equal((await remove(id)).status, 200);
      assert.equal(await onBoard(), false);
      // A business deleted before its Reels were withdrawn keeps them off the board too.
      await pool.query("UPDATE business_reel SET status='rejected' WHERE id=$1", [returned]);
      assert.equal(await onBoard(), false);
      const count = async (sql) => (await pool.query(sql, [id])).rows[0].n;
      assert.equal(
        await count("SELECT count(*)::int AS n FROM booking_staff WHERE business_id=$1"),
        0,
      );
      assert.equal(
        (await pool.query("SELECT sister_led FROM directory_business WHERE id=$1", [id])).rows[0]
          .sister_led,
        false,
      );
      assert.equal(
        await count("SELECT count(*)::int AS n FROM directory_business_image WHERE business_id=$1"),
        0,
      );
      assert.equal(
        await count(
          "SELECT count(*)::int AS n FROM business_reel_part p JOIN business_reel r ON r.id=p.reel_id WHERE r.business_id=$1",
        ),
        0,
      );
      assert.deepEqual(
        (await pool.query("SELECT status,has_poster FROM business_reel WHERE id=$1", [reel]))
          .rows[0],
        { status: "withdrawn", has_poster: false },
      );
      const row = (
        await pool.query(
          "SELECT title,description,contact_phone,address_line,city,latitude,longitude FROM directory_business WHERE id=$1",
          [id],
        )
      ).rows[0];
      assert.deepEqual(row, {
        title: "Uklonjena djelatnost",
        description: null,
        contact_phone: null,
        address_line: null,
        city: null,
        latitude: null,
        longitude: null,
      });
      // Someone else's review stays with its author; the owner's account is untouched.
      assert.equal(
        (await pool.query("SELECT count(*)::int AS n FROM business_review WHERE id=$1", [review]))
          .rows[0].n,
        1,
      );
      assert.equal(
        (await pool.query("SELECT erased_at FROM auth_user WHERE id=$1", [member.user.id])).rows[0]
          .erased_at,
        null,
      );
      // The erasure helper refuses a business that has not been deleted.
      const live = await fixture();
      await assert.rejects(pool.query("SELECT erase_business_content($1)", [live]), {
        code: "23514",
      });
    },
  );

  await t.test(
    'a new owner has to state "Vodi sestra" again, other changes leave the mark alone',
    async () => {
      const id = await fixture();
      const mark = async () =>
        (await pool.query("SELECT sister_led FROM directory_business WHERE id=$1", [id])).rows[0]
          .sister_led;
      assert.equal(await mark(), false);
      await pool.query("UPDATE directory_business SET sister_led=true WHERE id=$1", [id]);
      // Neither an edit, a verification nor a rewrite of the same owner touches it.
      await pool.query(
        "UPDATE directory_business SET title='Uklanjanje QA 2',description='Opis QA',version=version+1 WHERE id=$1",
        [id],
      );
      await pool.query("UPDATE directory_business SET is_verified=true WHERE id=$1", [id]);
      await pool.query("UPDATE directory_business SET owner_user_id=owner_user_id WHERE id=$1", [
        id,
      ]);
      assert.equal(await mark(), true);
      // The mark never sets a verification, and a verification never sets the mark.
      const plain = await fixture();
      await pool.query("UPDATE directory_business SET is_verified=true WHERE id=$1", [plain]);
      assert.deepEqual(
        (
          await pool.query(
            "SELECT id=$1 AS marked,sister_led,is_verified FROM directory_business WHERE id IN ($1,$2) ORDER BY 1",
            [id, plain],
          )
        ).rows,
        [
          { marked: false, sister_led: false, is_verified: true },
          { marked: true, sister_led: true, is_verified: true },
        ],
      );
      await pool.query(
        "UPDATE directory_business SET owner_user_id=$2,version=version+1,updated_at=clock_timestamp() WHERE id=$1",
        [id, other.user.id],
      );
      assert.equal(await mark(), false);
      // Even an update that hands the business over and sets the mark at once ends without it.
      await pool.query(
        "UPDATE directory_business SET owner_user_id=$2,sister_led=true WHERE id=$1",
        [id, member.user.id],
      );
      assert.equal(await mark(), false);
      // Leave nothing published behind for the cases that follow.
      assert.equal((await remove(id, member, 3)).status, 200);
      assert.equal((await remove(plain)).status, 200);
    },
  );

  await t.test(
    "open service, vehicle and accommodation bookings prevent removal, resolved entries keep their history",
    async () => {
      const id = await fixture();
      const service = randomUUID(),
        vehicle = randomUUID(),
        unit = randomUUID();
      await pool.query(
        "INSERT INTO booking_service(id,business_id,name,duration_minutes,price_minor) VALUES ($1,$2,'QA',30,0)",
        [service, id],
      );
      await pool.query(
        `INSERT INTO booking_entry(id,business_id,business_owner_user_id,business_title,created_by_user_id,kind,status,service_id,service_name,duration_minutes,timezone,starts_at,ends_at)
      VALUES($1,$2,$3,'QA',$3,'manual','confirmed',$4,'QA',30,'Europe/Sarajevo',now()+interval '1 day',now()+interval '1 day 30 minutes')`,
        [randomUUID(), id, member.user.id, service],
      );
      await blocked(id, "BUSINESS_HAS_BOOKINGS");
      await pool.query("UPDATE booking_entry SET status='completed' WHERE business_id=$1", [id]);
      await pool.query(
        "INSERT INTO rental_vehicle(id,business_id,free_slot,name,brand,model,seats,fuel,transmission,price_minor,price_unit,enabled,version) VALUES($1,$2,1,'QA','QA','QA',5,'diesel','manual',0,'day',true,1)",
        [vehicle, id],
      );
      await pool.query(
        `INSERT INTO rental_booking(id,business_id,vehicle_id,vehicle_key,actor_user_id,request_id,fingerprint,vehicle_version,vehicle_name,business_title,timezone,customer_id,customer_name,kind,status,starts_at,ends_at,price_minor,price_unit,total_minor)
      SELECT $1,$2,id,vehicle_key,$3,$4,repeat('a',64),1,'QA','QA','Europe/Sarajevo',$3,'QA','customer','requested',now()+interval '1 day',now()+interval '2 days',0,'day',0 FROM rental_vehicle WHERE id=$5`,
        [randomUUID(), id, other.user.id, randomUUID(), vehicle],
      );
      await blocked(id, "BUSINESS_HAS_BOOKINGS");
      await pool.query("UPDATE rental_booking SET status='declined' WHERE business_id=$1", [id]);
      await pool.query(
        "INSERT INTO stay_unit(id,business_id,free_slot,name,type,beds,price_minor,enabled,version) VALUES($1,$2,1,'QA','room',2,0,true,1)",
        [unit, id],
      );
      await pool.query(
        `INSERT INTO stay_booking(id,business_id,unit_id,unit_key,actor_user_id,request_id,fingerprint,unit_version,unit_name,business_title,timezone,customer_id,customer_name,kind,status,check_in,check_out,price_minor,total_minor)
      SELECT $1,$2,id,unit_key,$3,$4,repeat('b',64),1,'QA','QA','Europe/Sarajevo',$3,'QA','customer','confirmed',current_date+1,current_date+2,0,0 FROM stay_unit WHERE id=$5`,
        [randomUUID(), id, other.user.id, randomUUID(), unit],
      );
      await blocked(id, "BUSINESS_HAS_BOOKINGS");
      await pool.query("UPDATE stay_booking SET status='cancelled' WHERE business_id=$1", [id]);
      // The business's rules for guests are its own text and go with it (migration 0095).
      await pool.query(
        "INSERT INTO stay_rules(business_id,cancel_days,cancel_note,extra_rules) VALUES($1,3,'QA','QA')",
        [id],
      );
      assert.equal((await remove(id)).status, 200);
      assert.equal(
        (
          await pool.query("SELECT count(*)::int AS count FROM stay_rules WHERE business_id=$1", [
            id,
          ])
        ).rows[0].count,
        0,
      );
      for (const table of ["booking_entry", "rental_booking", "stay_booking"]) {
        assert.equal(
          (
            await pool.query(`SELECT count(*)::int AS count FROM ${table} WHERE business_id=$1`, [
              id,
            ])
          ).rows[0].count,
          1,
        );
      }
    },
  );
}
