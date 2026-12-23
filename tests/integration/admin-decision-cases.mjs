import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readBusinessView } from "../../src/lib/admin-businesses.ts";
import { businessesCsv, readBusinesses } from "../../src/server/admin/businesses.ts";
import { readAdminHome } from "../../src/server/admin/home.ts";
import { readLog } from "../../src/server/admin/log.ts";
import { readWaitingReports } from "../../src/server/admin/reports.ts";

/**
 * "Djelatnosti", "Prijave i pravila" and "Dnevnik" on the made-up rows of
 * admin-dashboard.test.mjs. Everything written here is undone at the end.
 */
export async function decisionCases(client, { b1, b4, b5 }) {
  await client.query("BEGIN");
  try {
    const q = (sql, values = []) => client.query(sql, values);
    const view = (query = "") => readBusinessView(new URLSearchParams(query));
    const list = (query) => readBusinesses(client, view(query));
    const ids = ({ rows }) => rows.map((row) => row.id).sort();

    // What waits stands first, and the older review queue is the same list with its filter.
    const all = await list();
    assert.deepEqual(all.counts, {
      sve: 3,
      "ceka-pregled": 1,
      objavljene: 2,
      nacrti: 0,
      "bez-fotografije": 1,
      "bez-tacke": 1,
      "kratak-opis": 1,
      sakrivene: 0,
    });
    assert.equal(all.rows[0].id, b5);
    assert.deepEqual(all.rows[0].owner, { id: "m5", name: "Osoba m5" });
    assert.deepEqual(ids(await list("odjeljak=pregled")), [b5]);
    // "Vrijedi pogledati" of Danas counts what these filters open.
    for (const show of ["bez-tacke", "bez-fotografije", "kratak-opis"])
      assert.deepEqual(ids(await list(`prikaz=${show}`)), [b4], show);
    const { attention } = await readAdminHome(client);
    assert.equal(attention.noPin, all.counts["bez-tacke"]);
    assert.equal(attention.noPhoto, all.counts["bez-fotografije"]);
    assert.equal(attention.noDescription, all.counts["kratak-opis"]);
    assert.deepEqual(ids(await list("trazi=osoba m4")), [b4]);
    assert.equal((await list("trazi=nema takve")).counts.sve, 0);
    assert.equal((await businessesCsv(client, view())).trim().split("\r\n").length, 4);
    // A change on a published business waits like a new one.
    await q("UPDATE directory_business SET editorial_revision='{\"fields\":{}}' WHERE id=$1", [b1]);
    assert.deepEqual(ids(await list("odjeljak=pregled")), [b1, b5].sort());

    // A reported review, a broken rule and an inspector's finding wait together, newest first.
    const review = randomUUID();
    await q(
      "INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version) VALUES($1,$2,'m4',1,'Loše.',current_date,1)",
      [review, b1],
    );
    const reported = randomUUID(),
      broken = randomUUID(),
      visited = randomUUID();
    await q(
      `INSERT INTO business_review_report(id,request_id,review_id,business_id,reporter_user_id,reason,explanation,created_at)
       VALUES($1,$2,$3,$4,'m1','no_such_guest','Ovaj gost nije bio.',now()-interval '3 hours')`,
      [reported, randomUUID(), review, b1],
    );
    await q(
      `INSERT INTO business_report(id,business_id,rule,details,from_guest,created_at)
       VALUES($1,$2,'meat_standard','Na meniju piše svinjetina.',true,now()-interval '1 hour')`,
      [broken, b4],
    );
    await q("INSERT INTO inspector(user_id,marked_by) VALUES('m1','owner')");
    await q(
      `INSERT INTO inspection(id,request_id,business_id,inspector_user_id,rule,brief,assigned_by)
       VALUES($1,$2,$3,'m1','meat_standard','Provjeri meni i dobavljača.','owner')`,
      [visited, randomUUID(), b4],
    );
    await q(
      `UPDATE inspection SET status='reported',finding='all_fine',observed='Sve je uredno.',
              visited_on=current_date,reported_at=now()-interval '2 hours' WHERE id=$1`,
      [visited],
    );
    assert.deepEqual(
      (await readWaitingReports(client)).map((row) => [row.id, row.kind, row.business]),
      [
        [broken, "moderation", "Djelatnost m4"],
        [visited, "moderation", "Djelatnost m4"],
        [reported, "reviews", "Djelatnost m1"],
      ],
    );
    assert.deepEqual(
      (await readAdminHome(client)).cases
        .filter((item) => ["reviews", "moderation"].includes(item.kind))
        .map((item) => item.id)
        .sort(),
      [broken, reported, visited].sort(),
    );

    // The log: one row in every table it reads, each told in words with who did it.
    const empty = await readLog(client, { show: "odluke", q: "", page: 1 });
    assert.deepEqual(empty, { rows: [], total: 0 });
    const at = (hours) => `now()-interval '${hours} hours'`;
    await q(
      `INSERT INTO account_suspension(id,request_id,user_id,reason,suspended_by,created_at)
       VALUES($1,$2,'m3','Lažno se predstavlja.','owner',${at(20)})`,
      [randomUUID(), randomUUID()],
    );
    await q(
      `INSERT INTO auth_account_audit(id,actor_user_id,target_user_id,action,previous_approval,next_approval,previous_role,next_role,created_at)
       VALUES($1,'owner','m3','approval','pending','suspended','member','member',${at(20)}),
             ($2,'owner','m2','approval','pending','approved','member','member',${at(19)}),
             ($3,'owner','owner','create-administration','approved','approved','owner','owner',${at(18)})`,
      [randomUUID(), randomUUID(), randomUUID()],
    );
    const audit = (id, actor, action, from, to, reason, hours) =>
      q(
        `INSERT INTO directory_moderation_audit(id,actor_user_id,business_id,action,previous_status,next_status,previous_version,next_version,reason,created_at)
         SELECT $1,$2,id,$4,$5,$6,version,version+1,$7,${at(hours)} FROM directory_business WHERE id=$3`,
        [randomUUID(), actor, id, action, from, to, reason],
      );
    await audit(b1, "owner", "moderate", "pending", "published", null, 17);
    await audit(b4, "owner", "moderate", "pending", "draft", "Nedostaje adresa.", 16);
    await audit(b4, "owner", "reject-changes", "published", "published", "Pogrešna slika.", 15);
    await audit(b4, "owner", "owner-update", "published", "published", "Druga kategorija", 14);
    // Her own step is hers, not the administration's.
    await audit(b1, "m1", "publish", "draft", "pending", null, 13);
    // Hidden and restored by the administration; hers alone would leave no row at all.
    await audit(b4, "owner", "archive", "published", "archived", null, 13.5);
    await audit(b4, "owner", "recover", "archived", "published", null, 13.4);
    await q(
      `INSERT INTO business_review_event(id,review_id,actor_user_id,action,previous_version,next_version,previous_rating,next_rating,reason,created_at)
       SELECT $1,r.id,'owner','hide',r.version,r.version+1,r.rating,r.rating,'Vrijeđa vlasnika.',${at(13.3)}
         FROM business_review r JOIN business_review_report rr ON rr.review_id=r.id WHERE rr.id=$2`,
      [randomUUID(), reported],
    );
    await q(
      `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,has_poster,review_reason,reviewed_by,reviewed_at)
       VALUES($1,$2,'m1','Reel','rejected',100,5000,false,'Ne vidi se ništa.','owner',${at(12)})`,
      [randomUUID(), b1],
    );
    const question = async (topic, answer, hours) =>
      q(
        `INSERT INTO support_request(id,actor_id,subject,reference,details,created_at,resolved_at,resolved_by,answer)
         VALUES($1,'m4','help',$2,'Kako?',now()-interval '3 days',${at(hours)},'owner',$3)`,
        [randomUUID(), `${topic}--${randomUUID()}`, answer],
      );
    await question("ostalo", "Ovako.", 11);
    await question("ostalo", null, 10);
    await q(
      `INSERT INTO business_warning(id,request_id,business_id,owner_user_id,sequence,rule,finding,source,issued_by,issued_at)
       VALUES($1,$2,$3,'m4',1,'meat_standard','Na meniju je bilo svinjetine.','administration','owner',${at(9)})`,
      [randomUUID(), randomUUID(), b4],
    );
    await q(
      `UPDATE business_report SET status='dismissed',decided_by='owner',decided_at=${at(8)} WHERE id=$1`,
      [broken],
    );
    await q(
      `UPDATE inspection SET status='closed',decided_by='owner',decided_at=${at(7)} WHERE id=$1`,
      [visited],
    );
    await q(
      `UPDATE business_review_report SET status='removed',decided_by='owner',decided_at=${at(6)},decision_note='Nije bio gost.' WHERE id=$1`,
      [reported],
    );
    await q(
      `INSERT INTO profile_verification_decision(kind,target_id,result_version,verified,actor_user_id,reason,decided_at)
       VALUES('person','m4',1,true,'owner','Vidjeli dokument.',${at(5)}),
             ('business',$1,1,true,'owner','Obišli radnju.',${at(4)})`,
      [b4],
    );
    await q(
      `INSERT INTO promotion_scope(kind,scope_key) VALUES('home','*') ON CONFLICT DO NOTHING`,
    );
    await q(
      `INSERT INTO promotion_order(id,business_id,owner_id,kind,scope_id,scope_key,duration_days,starts_at,ends_at,
         amount_bam_minor,amount_eur_minor,payment_reference,status,confirmed_by,confirmed_at,manual,note)
       SELECT $1,$2,'m1','home',id,'*',7,now(),now()+7*interval '24 hours',2500,round(2500*100000/195583.0),$3,
              'active','owner',${at(3)},true,'Poklon' FROM promotion_scope WHERE kind='home' AND scope_key='*'`,
      [randomUUID(), b1, `AHI-${randomBytes(16).toString("hex")}`],
    );
    await q(
      `INSERT INTO billing_webhook_inbox(mode,event_id,event_type,event_at,body,body_sha256,user_id,status,outcome,received_at,resolved_at,resolved_by,resolution_note)
       VALUES('test','evt_log','payment.succeeded',now(),'{}',repeat('b',64),'m4','held','amount_mismatch',now()-interval '1 day',${at(2)},'owner','Vraćeno u Dodu.')`,
    );
    await q(
      `UPDATE investor_application SET status='contacted',updated_by='owner',updated_at=${at(1)}`,
    );
    const { rows: decided, total } = await readLog(client, { show: "odluke", q: "", page: 1 });
    assert.equal(total, decided.length);
    assert.ok(decided.every((row) => row.who === "Osoba owner"));
    assert.deepEqual(
      decided.map(({ kind, what, subject, href }) => [kind, what, subject, href]),
      [
        [
          "investor",
          "Prijava investitora: kontaktirana",
          "Investitor",
          "/administracija/investitori",
        ],
        [
          "payment",
          "Uplata provjerena",
          "Osoba m4: Vraćeno u Dodu.",
          "/administracija?odjeljak=uplate&clan=m4",
        ],
        [
          "payment",
          "Pušteno plaćeno mjesto: prvi u pretrazi",
          "Djelatnost m1: Poklon",
          `/administracija?odjeljak=pregled&djelatnost=${b1}`,
        ],
        [
          "business",
          "Djelatnost verifikovana",
          "Djelatnost m4: Obišli radnju.",
          `/administracija?odjeljak=pregled&djelatnost=${b4}`,
        ],
        [
          "member",
          "Profil verifikovan",
          "Osoba m4: Vidjeli dokument.",
          "/administracija/clanovi/m4",
        ],
        [
          "report",
          "Recenzija uklonjena",
          "Djelatnost m1: Nije bio gost.",
          `/administracija?odjeljak=pregled&djelatnost=${b1}`,
        ],
        [
          "report",
          "Nalaz inspektora zatvoren bez opomene",
          "Djelatnost m4: Standard za meso",
          `/administracija?odjeljak=pregled&djelatnost=${b4}`,
        ],
        [
          "report",
          "Prijava djelatnosti odbačena",
          "Djelatnost m4: Standard za meso",
          `/administracija?odjeljak=pregled&djelatnost=${b4}`,
        ],
        [
          "report",
          "Opomena 1 od 3",
          "Djelatnost m4: Standard za meso",
          "/administracija/opomene/nalog/m4",
        ],
        [
          "request",
          "Zatvoreno bez odgovora",
          "Osoba m4 pita za pomoć",
          "/administracija/clanovi/m4",
        ],
        ["request", "Poslan odgovor", "Osoba m4: Ovako.", "/administracija/clanovi/m4"],
        [
          "reel",
          "Reel vraćen",
          "Djelatnost m1: Ne vidi se ništa.",
          `/administracija?odjeljak=pregled&djelatnost=${b1}`,
        ],
        [
          "report",
          "Recenzija sakrivena",
          "Djelatnost m1: Vrijeđa vlasnika.",
          `/administracija?odjeljak=pregled&djelatnost=${b1}`,
        ],
        [
          "business",
          "Djelatnost vraćena iz arhive",
          "Djelatnost m4",
          `/administracija?odjeljak=pregled&djelatnost=${b4}`,
        ],
        [
          "business",
          "Djelatnost sakrivena",
          "Djelatnost m4",
          `/administracija?odjeljak=pregled&djelatnost=${b4}`,
        ],
        [
          "business",
          "Izmjene vraćene",
          "Djelatnost m4: Pogrešna slika.",
          `/administracija?odjeljak=pregled&djelatnost=${b4}`,
        ],
        [
          "business",
          "Djelatnost vraćena na dopunu",
          "Djelatnost m4: Nedostaje adresa.",
          `/administracija?odjeljak=pregled&djelatnost=${b4}`,
        ],
        [
          "business",
          "Djelatnost objavljena",
          "Djelatnost m1",
          `/administracija?odjeljak=pregled&djelatnost=${b1}`,
        ],
        ["member", "Nalog odobren", "Osoba m2", "/administracija/clanovi/m2"],
        [
          "member",
          "Nalog suspendovan",
          "Osoba m3: Lažno se predstavlja.",
          "/administracija/clanovi/m3",
        ],
      ],
    );

    await q(
      `INSERT INTO account_package_decision(user_id,result_version,previous_package,package,actor_user_id,reason,decided_at)
       VALUES('m1',1,'basic','startup','owner','Poklon za prvu godinu',${at(6)})`,
    );
    await q(
      "INSERT INTO preregistration_account(user_id,imported_at,imported_by,account_created,notify,notice_id) VALUES('m1',$1,'owner',true,false,$2),('m4',$1,'owner',true,false,$3)",
      [new Date(Date.now() - 5 * 3600_000), randomUUID(), randomUUID()],
    );
    await q(
      `INSERT INTO home_banner(id,url,title,starts_at,active,created_by,created_at,updated_by,updated_at)
       VALUES($1,'/blog','Proljetna akcija',now(),false,'owner',${at(9)},'owner',${at(4)})`,
      [randomUUID()],
    );
    await q(
      `INSERT INTO home_featured(business_id,position,chosen_by,chosen_at) VALUES($1,0,'owner',${at(3)})`,
      [b1],
    );
    await q(
      `INSERT INTO content_text(source,words,updated_by,updated_at) VALUES('Dobro došli','{"bs":"Selam"}','owner',${at(2)})`,
    );
    await q(
      `INSERT INTO blog_article(slug,category,title,excerpt,body,published_at,updated_at)
       VALUES('dnevnik-proba','vodici','Kako početi','Kratak uvod u vodič.','${"Tekst. ".repeat(6)}',now(),${at(1)})`,
    );
    await q(
      `INSERT INTO social_post(id,account_id,business_id,period,slot,body,status,decided_at,published_at,published_by)
       VALUES($1,'m1',$2,'2026-12',1,'Dođite.','published',now(),now(),'owner')`,
      [randomUUID(), b1],
    );
    const changed = await readLog(client, { show: "promjene", q: "", page: 1 });
    assert.ok(changed.rows.every((row) => row.what && row.subject));
    assert.deepEqual(
      changed.rows
        // The articles the migrations bring are dated by the run itself.
        .filter((row) => row.what !== "Članak na blogu" || row.subject === "Kako početi")
        .map(({ what, subject, who }) => [what, subject, who]),
      [
        ["Objavljeno na mrežama", "Djelatnost m1", "Osoba owner"],
        ["Članak na blogu", "Kako početi", null],
        ["Promijenjen tekst", "Dobro došli", "Osoba owner"],
        ["Istaknuto na početnoj", "Djelatnost m1", "Osoba owner"],
        ["Baner na početnoj ugašen", "Proljetna akcija", "Osoba owner"],
        ["Uvezene pretprijave", "2 osobe", "Osoba owner"],
        ["Članarina promijenjena u Startup", "Osoba m1: Poklon za prvu godinu", "Osoba owner"],
        ["Promijenjeni podaci djelatnosti", "Djelatnost m4: Druga kategorija", "Osoba owner"],
        ["Napravljen nalog administracije", "Osoba owner", "Osoba owner"],
      ],
    );
    // A page past the end is empty, and still knows how much there is.
    const past = await readLog(client, { show: "odluke", q: "", page: 3 });
    assert.deepEqual([past.rows.length, past.total], [0, total]);
    // Changes of one moment do not stand on two pages, and none is left out.
    await q(
      `INSERT INTO content_text(source,words,updated_by,updated_at)
       SELECT 'Tekst '||n,'{"bs":"Novi"}','owner',now() FROM generate_series(1,60) n`,
    );
    const seen = [];
    for (const page of [1, 2]) {
      const { rows } = await readLog(client, { show: "promjene", q: "", page });
      seen.push(...rows.filter((row) => row.subject.startsWith("Tekst ")).map((row) => row.id));
    }
    assert.deepEqual([seen.length, new Set(seen).size], [60, 60]);
  } finally {
    await client.query("ROLLBACK");
  }
}
