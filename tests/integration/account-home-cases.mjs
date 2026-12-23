import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readOverview } from "../../src/lib/account-overview.ts";
import { createAccountHttpHandler } from "../../src/server/account-http.ts";
import { readOwnerOverview } from "../../src/server/account-overview.ts";

/** "Pregled" on a computer: the overview's answer to ?pregled=1 (src/server/account-home.ts). */
export async function testAccountHome(t, { pool, accounts, operator, customer, baseURL }) {
  await t.test(
    "a member's Pregled counts this week over her businesses and lists what waits for her, newest first",
    async () => {
      const client = await pool.connect();
      const q = (sql, values = []) => client.query(sql, values);
      const owner = "home_owner",
        guest = "home_guest";
      const read = async (id = owner) =>
        readOverview({ overview: await readOwnerOverview(client, id, true) }, id).home;
      try {
        await q("BEGIN");
        for (const [id, name] of [
          [owner, "Vlasnica Testna"],
          [guest, "Amira Testna"],
        ])
          await q(
            `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
             VALUES($1,$2,$1||'@fixture.invalid',true,'member','approved')`,
            [id, name],
          );
        // Without a business there are no zeros: only what somebody wrote to her.
        assert.deepEqual(await read(), { week: null, waiting: [], requests: 0, businesses: [] });

        const category = randomUUID();
        await q(
          "INSERT INTO directory_category(id,name,slug) VALUES($1,'Mesnice','home-mesnice')",
          [category],
        );
        const business = async (title, status, order, holder = owner) => {
          const id = randomUUID();
          await q(
            `INSERT INTO directory_business(id,title,owner_user_id,category_id,status,published_at,archived_at,updated_at)
             VALUES($1,$2,$3,$4,$5,CASE WHEN $5='published' THEN now() END,CASE WHEN $5='archived' THEN now() END,
               now()-make_interval(mins=>$6))`,
            [id, title, holder, category, status, order],
          );
          return id;
        };
        const avlija = await business("Avlija", "published", 1),
          most = await business("Most", "published", 2);
        const draft = await business("Nacrt", "draft", 0);
        const archived = await business("Zatvorena", "archived", 0),
          foreign = await business("Tuđa", "published", 0, guest);
        await q(`UPDATE directory_business SET editorial_revision='{"fields":{}}' WHERE id=$1`, [
          avlija,
        ]);
        await q("UPDATE directory_business SET suspended_at=now(),suspended_by=$2 WHERE id=$1", [
          draft,
          operator.user.id,
        ]);

        // This week begins on Monday in Sarajevo: Sunday's numbers stay out, whatever day it is.
        const monday = "date_trunc('week', now() AT TIME ZONE 'Europe/Sarajevo')::date";
        for (const [id, day, views] of [
          [avlija, monday, 30],
          [most, monday, 5],
          [avlija, `${monday}-1`, 100],
          [archived, monday, 1000],
          [foreign, monday, 1000],
        ])
          await q(`INSERT INTO business_view_day(business_id,day,views) VALUES($1,${day},$2)`, [
            id,
            views,
          ]);
        for (const [day, kind, touches] of [
          [monday, "call", 4],
          [monday, "message", 3],
          [monday, "map", 50],
          [`${monday}-1`, "call", 60],
        ])
          await q(
            `INSERT INTO business_touch_day(business_id,day,kind,touches) VALUES($1,${day},$2,$3)`,
            [avlija, kind, touches],
          );

        const service = randomUUID();
        await q(
          "INSERT INTO booking_service(id,business_id,name,duration_minutes,price_minor) VALUES($1,$2,'Večera',30,0)",
          [service, avlija],
        );
        const appoint = (status, starts, made, proposed = false) =>
          q(
            `INSERT INTO booking_entry(id,business_id,business_owner_user_id,business_title,customer_user_id,created_by_user_id,
               kind,status,service_id,service_name,duration_minutes,timezone,starts_at,ends_at,created_at,proposed_starts_at,proposed_ends_at)
             SELECT $1,$2,$3,'Staro ime',$4,$4,'customer',$5,$6,'Večera',30,'Europe/Sarajevo',at.starts,at.starts+interval '30 min',
               ${made},CASE WHEN $7 THEN at.starts+interval '1 day' END,CASE WHEN $7 THEN at.starts+interval '25 hours' END
             FROM (SELECT date_trunc('minute',now())+${starts} AS starts) at`,
            [randomUUID(), avlija, owner, guest, status, service, proposed],
          );
        const lastWeek = `${monday}::timestamp AT TIME ZONE 'Europe/Sarajevo' - interval '1 hour'`;
        await appoint("requested", "interval '10 days'", "now()-interval '3 seconds'");
        await appoint("requested", "interval '11 days'", lastWeek);
        // The owner proposed another time: the customer answers now, but the booking is new.
        await appoint("requested", "interval '12 days'", "now()", true);
        await appoint("cancelled", "interval '13 days'", "now()");
        await appoint("requested", "-interval '30 days'", "now()-interval '40 days'");

        const vehicle = randomUUID(),
          unit = randomUUID(),
          rental = randomUUID(),
          stay = randomUUID();
        await q(
          `INSERT INTO rental_vehicle(id,business_id,free_slot,name,brand,model,seats,fuel,transmission,price_minor,price_unit,enabled)
           VALUES($1,$2,1,'Golf','Marka','Model',4,'diesel','manual',100,'day',true)`,
          [vehicle, most],
        );
        await q(
          `INSERT INTO rental_booking(id,business_id,vehicle_id,vehicle_key,actor_user_id,request_id,fingerprint,vehicle_version,
             vehicle_name,business_title,timezone,customer_id,customer_name,kind,status,starts_at,ends_at,price_minor,price_unit,total_minor)
           SELECT $1,business_id,id,vehicle_key,$3,$1,repeat('a',64),1,'Golf','Most','Europe/Sarajevo',$3,'Gost','customer','requested',
             now()+interval '2 days',now()+interval '3 days',100,'day',100 FROM rental_vehicle WHERE id=$2`,
          [rental, vehicle, guest],
        );
        await q(
          "INSERT INTO stay_unit(id,business_id,free_slot,name,type,beds,price_minor,enabled) VALUES($1,$2,1,'Soba','room',2,100,true)",
          [unit, most],
        );
        await q(
          `INSERT INTO stay_booking(id,business_id,unit_id,unit_key,actor_user_id,request_id,fingerprint,unit_version,unit_name,
             business_title,timezone,customer_id,customer_name,kind,status,check_in,check_out,price_minor,total_minor,adults,children)
           SELECT $1,business_id,id,unit_key,$3,$1,repeat('b',64),1,'Soba','Most','Europe/Sarajevo',$3,'Gost','customer','requested',
             (now() AT TIME ZONE 'Europe/Sarajevo')::date+20,(now() AT TIME ZONE 'Europe/Sarajevo')::date+22,100,200,2,1
           FROM stay_unit WHERE id=$2`,
          [stay, unit, guest],
        );
        for (const [table, id, ago] of [
          ["rental", rental, 2],
          ["stay", stay, 1],
        ])
          await q(
            `INSERT INTO ${table}_booking_event(booking_id,version,actor_user_id,action,created_at)
             VALUES($1,1,$2,'request',now()-make_interval(secs=>$3))`,
            [id, guest, ago],
          );

        // Two reviewers: one without an answer, one the owner answered; an old one is not new.
        const review = async (author, businessId, rating, made, answered = false) => {
          const id = randomUUID();
          await q(
            `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
             VALUES($1,'Gost','${author}@fixture.invalid',true,'member','approved')`,
            [author],
          );
          await q(
            `INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version,created_at)
             VALUES($1,$2,$3,$4,'Uredno, brzo i ljubazno, preporuka za sve.',current_date,1,${made})`,
            [id, businessId, author, rating],
          );
          if (answered)
            await q(
              "INSERT INTO business_review_reply(review_id,author_user_id,body) VALUES($1,$2,'Hvala')",
              [id, owner],
            );
        };
        await review("home_r1", most, 4, "now()-interval '1 minute'");
        await review("home_r2", avlija, 5, "now()", true);
        await review("home_r3", avlija, 5, "now()-interval '31 days'");

        // A person wrote to her, and a business she asked answered later: the later one is shown.
        const thread = async (kind, left, right, businessId, sender, body, ago) => {
          const id = randomUUID();
          await q(
            `INSERT INTO message_thread(id,kind,left_user_id,right_user_id,business_id,created_by_user_id,latest_sequence)
             VALUES($1,$2,$3,$4,$5,$3,0)`,
            [id, kind, left, right, businessId],
          );
          await q("INSERT INTO message_thread_member(thread_id,user_id) VALUES($1,$2),($1,$3)", [
            id,
            left,
            right,
          ]);
          await q(
            "UPDATE message_thread SET latest_sequence=1,updated_at=now()-make_interval(secs=>$2) WHERE id=$1",
            [id, ago],
          );
          await q(
            "INSERT INTO message_message(id,thread_id,sender_user_id,sequence,body,created_at) VALUES($1,$2,$3,1,$4,now()-make_interval(secs=>$5))",
            [randomUUID(), id, sender, body, ago],
          );
          return id;
        };
        await thread("person", guest, owner, null, guest, "Selam!", 40);
        await thread("business", owner, guest, foreign, guest, "Imamo slobodno.", 20);
        const sent = await thread("business", guest, owner, avlija, owner, "Vidimo se.", 10);

        const home = await read();
        assert.deepEqual(home.week, { views: 35, contacts: null, bookings: 4 });
        assert.equal(home.requests, 4);
        assert.deepEqual(
          home.businesses.map(({ id: _id, ...row }) => row),
          [
            {
              title: "Avlija",
              status: "published",
              category: "Mesnice",
              changes: true,
              suspended: false,
            },
            {
              title: "Most",
              status: "published",
              category: "Mesnice",
              changes: false,
              suspended: false,
            },
            {
              title: "Nacrt",
              status: "draft",
              category: "Mesnice",
              changes: false,
              suspended: true,
            },
          ],
        );
        const [first, second, third, message, newReview, older] = home.waiting;
        assert.equal(home.waiting.length, 6);
        assert.deepEqual(
          [first, second, third, older].map((row) => [
            row.request.kind,
            row.request.name,
            row.people,
          ]),
          [
            ["stay", "Soba", 3],
            ["rental", "Golf", null],
            ["service", "Večera", null],
            ["service", "Večera", null],
          ],
        );
        // The business's name of today, not the one the entry was made under.
        assert.equal(third.request.businessTitle, "Avlija");
        assert.equal(first.href, `/nalog?odjeljak=djelatnosti&kalendar=stay&djelatnost=${most}`);
        assert.match(
          third.href,
          new RegExp(`^/nalog\\?odjeljak=djelatnosti&kalendar=service&djelatnost=${avlija}&dan=`),
        );
        // As a customer she reads the business's name, never whose it is.
        assert.deepEqual(
          [message.kind, message.name, message.text, message.content, message.href],
          [
            "message",
            "Tuđa",
            "Imamo slobodno.",
            "text",
            `/nalog?odjeljak=poruke&djelatnost=${foreign}`,
          ],
        );
        assert.deepEqual(
          [newReview.kind, newReview.business, newReview.rating, newReview.href],
          ["review", "Most", 4, `/djelatnosti/${most}#recenzije`],
        );

        // Calls and messages come with the memberships whose "Statistika" counts them.
        await q("INSERT INTO account_package(user_id,package,version) VALUES($1,'startup',1)", [
          owner,
        ]);
        assert.equal((await read()).week.contacts, 7);

        // The guest reads her own: the answer in her conversation with "Avlija", as its customer.
        const other = await read(guest);
        assert.equal(other.week.views, 1000);
        assert.equal(other.requests, 0);
        assert.deepEqual(
          other.waiting.map((row) => [row.name, row.text, row.href]),
          [["Avlija", "Vidimo se.", `/nalog?odjeljak=poruke&djelatnost=${avlija}`]],
        );
        await q(
          "UPDATE message_thread_member SET read_sequence=1 WHERE thread_id=$1 AND user_id=$2",
          [sent, guest],
        );
        assert.deepEqual((await read(guest)).waiting, []);
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    },
  );
  await t.test("only the signed-in account reads it, at one exact address", async () => {
    const http = createAccountHttpHandler({ service: accounts, baseURL });
    const request = (search, headers) =>
      http(new Request(`${baseURL}/api/account/overview${search}`, { headers }));
    assert.equal((await request("?pregled=1", {})).status, 401);
    const mismatch = new Headers(operator.headers);
    mismatch.set("X-AhiBizz-Account-ID", customer.user.id);
    assert.ok([401, 403].includes((await request("?pregled=1", mismatch)).status));
    for (const search of ["?pregled=2", "?pregled=1&dana=7", `?userId=${customer.user.id}`])
      assert.equal((await request(search, operator.headers)).status, 404, search);
    const answer = await (await request("?pregled=1", operator.headers)).json();
    assert.ok(readOverview(answer, operator.user.id).home);
    // The plain address, which every page of the site reads, stays without it.
    assert.equal((await (await request("", operator.headers)).json()).overview.home, undefined);
  });
}
