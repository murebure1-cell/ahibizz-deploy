import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { communityRules } from "../../src/lib/community-rules.ts";
import { helpTopicIds, helpTopics } from "../../src/lib/help-center.ts";
import { readContent, readOffers } from "../../src/server/admin/content.ts";
import {
  readHelp,
  readTexts,
  readTranslationRequest,
  saveText,
} from "../../src/server/admin/texts.ts";

const refused = (status, code) => (error) => error.status === status && error.code === code;

/**
 * "Sadržaj" on the made-up rows of admin-dashboard.test.mjs: b1 of m1 and b4 of m4 are published.
 * Everything written here is undone at the end.
 */
export async function contentCases(client, { b1, b4 }) {
  const mode = process.env.AHIBIZZ_BILLING;
  await client.query("BEGIN");
  try {
    process.env.AHIBIZZ_BILLING = "off";
    await hub(client, { b1, b4 });
    await offers(client, { b1, b4 });
    await texts(client);
  } finally {
    await client.query("ROLLBACK");
    if (mode === undefined) delete process.env.AHIBIZZ_BILLING;
    else process.env.AHIBIZZ_BILLING = mode;
  }
}

async function hub(client, { b1, b4 }) {
  const before = await readContent(client);
  assert.equal(before.site, null);
  assert.equal(before.home, null);
  assert.deepEqual(
    [
      before.banners,
      before.reels,
      before.reviews,
      before.offers,
      before.posts,
      before.untranslated,
    ],
    [0, 0, 0, 0, 0, 0],
  );
  assert.equal(before.questions, helpTopicIds.length);
  assert.ok(before.mails > 10);

  const at = "2026-12-12T10:00:00.000Z";
  await client.query(
    `INSERT INTO platform_settings(key,value,updated_at) VALUES
      ('landing.editor',jsonb_build_object('history',jsonb_build_array(
        jsonb_build_object('at',$1::text),jsonb_build_object('at','2026-12-01T10:00:00.000Z'))),now()),
      ('appearance.visual_design','{"revision":2,"draft":{"a":1},"published":{"a":0}}',$1::timestamptz)`,
    [at],
  );
  await client.query(
    `INSERT INTO home_banner(id,url,title,starts_at) VALUES($1,'/mapa','Naš baner',now()-interval '1 hour'),
      ($2,'/mapa','Naš drugi',now()-interval '1 hour')`,
    [randomUUID(), randomUUID()],
  );
  // One paid banner stands, one waits for the administration.
  const scope = (
    await client.query(
      "INSERT INTO promotion_scope(kind,scope_key) VALUES('banner','@country:BA') RETURNING id",
    )
  ).rows[0].id;
  for (const [business, owner, status] of [
    [b1, "m1", "active"],
    [b4, "m4", "pending"],
  ])
    await client.query(
      `INSERT INTO promotion_order(id,business_id,owner_id,kind,scope_id,scope_key,duration_days,starts_at,ends_at,
         amount_bam_minor,amount_eur_minor,payment_reference,status,confirmed_by,confirmed_at,paid_credits,credit_mode,request_id)
       VALUES($1,$2,$3,'banner',$4,'@country:BA',7,now(),now()+interval '168 hours',8000,4090,$5,$6::text,
         CASE WHEN $6='active' THEN 'owner' END,CASE WHEN $6='active' THEN now() END,800,'live',$7)`,
      [
        randomUUID(),
        business,
        owner,
        scope,
        `AHI-${randomBytes(16).toString("hex")}`,
        status,
        randomUUID(),
      ],
    );
  await client.query(
    `INSERT INTO blog_article(slug,category,title,excerpt,body,published_at) VALUES
      ('objavljen-clanak','novosti','Objavljen','Kratak uvod u članak',repeat('Tekst članka. ',5),now()),
      ('nacrt-clanka','novosti','Nacrt','Kratak uvod u članak',repeat('Tekst članka. ',5),NULL)`,
  );
  await client.query(
    `INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version)
     VALUES($1,$2,'m4',5,'Uredno, brzo i ljubazno, preporuka svima.',current_date,1)`,
    [randomUUID(), b1],
  );
  for (const [slot, status] of [
    [1, "approved"],
    [2, "waiting"],
  ])
    await client.query(
      `INSERT INTO social_post(id,account_id,business_id,period,slot,body,status,decided_at)
       VALUES($1,'m1',$2,'2026-12',$3,'Objava',$4::text,CASE WHEN $4<>'waiting' THEN now() END)`,
      [randomUUID(), b1, slot, status],
    );
  const after = await readContent(client);
  assert.deepEqual(after.site, { draft: false, at });
  assert.deepEqual(after.home, { draft: true, at });
  assert.deepEqual(
    [after.banners, after.articles - before.articles, after.reviews, after.posts],
    [2, 1, 1, 1],
  );
  await client.query(
    `UPDATE platform_settings SET value='{"revision":3,"draft":{"b":[1],"a":1},"published":{"a":1,"b":[1]}}'
      WHERE key='appearance.visual_design'`,
  );
  await client.query(
    `UPDATE platform_settings SET value=value||'{"draft":{"a":1},"published":{"a":0}}',
        updated_at='2026-12-14T10:00:00Z' WHERE key='landing.editor'`,
  );
  const later = await readContent(client);
  assert.equal(later.home.draft, false);
  assert.deepEqual(later.site, { draft: true, at: "2026-12-14T10:00:00.000Z" });
}

async function offers(client, { b1, b4 }) {
  const today = "(now() AT TIME ZONE 'Europe/Sarajevo')::date";
  const add = async (business, title, [kind, value, gift], from, to, { ended, max } = {}) => {
    const id = randomUUID();
    await client.query(
      `INSERT INTO business_offer(id,business_id,title,kind,value,gift,repeat,starts_on,ends_on,ended_at,max_total,code_key)
       VALUES($1,$2,$3,$4,$5,$6,'once',${today}+$7::int,${today}+$8::int,now()-make_interval(days => $9::int),$10,$11)`,
      [
        id,
        business,
        title,
        kind,
        value,
        gift,
        from,
        to,
        ended ?? null,
        max ?? null,
        randomBytes(32),
      ],
    );
    return id;
  };
  const live = await add(b1, "Zimska akcija", ["percent", 20, null], -3, 4, { max: 50 });
  await add(b1, "Uz ručak", ["gift", null, "Kafa"], -9, -2);
  await add(b4, "Prekinuta", ["amount", 1000, null], -3, 9, { ended: 1 });
  await add(b4, "Od sutra", ["percent", 10, null], 1, 9);
  await client.query(
    `INSERT INTO business_offer_daily(offer_id,day,uses) VALUES($1,${today},4),($1,${today}-1,8)`,
    [live],
  );
  const list = (show, page = 1) => readOffers(client, { show, q: "", page });
  const active = await list("aktivne");
  assert.deepEqual(active.counts, { aktivne: 1, zavrsene: 2, sve: 4 });
  assert.equal(active.rows.length, 1);
  const { from, to, ...offer } = active.rows[0];
  assert.deepEqual(offer, {
    id: live,
    title: "Zimska akcija",
    business: { id: b1, title: "Djelatnost m1" },
    kind: "percent",
    value: 20,
    gift: null,
    state: "live",
    uses: 12,
    maxTotal: 50,
  });
  assert.equal(Date.parse(to) - Date.parse(from), 7 * 86_400_000);
  const ended = (await list("zavrsene")).rows;
  assert.deepEqual(ended.map((row) => [row.title, row.state]).sort(), [
    ["Prekinuta", "ended"],
    ["Uz ručak", "ended"],
  ]);
  // One that its business ended early lasted until that day, not until the day it was meant to.
  const cut = ended.find((row) => row.title === "Prekinuta");
  assert.equal(Date.parse(cut.to) - Date.parse(cut.from), 2 * 86_400_000);
  assert.equal((await list("sve")).rows.find((row) => row.title === "Od sutra").state, "upcoming");
  assert.deepEqual((await list("sve", 2)).rows, []);
  assert.equal((await readContent(client)).offers, 1);
}

async function texts(client) {
  const all = { show: "svi", q: "", page: 1 };
  const list = (view = {}) => readTexts(client, { ...all, ...view });
  const save = (body) => saveText(client, { actorId: "owner", body });
  const first = await list();
  assert.ok(first.counts.svi > 3000);
  assert.equal(first.rows.length, 30);
  assert.deepEqual([first.counts.izmijenjeni, first.counts["bez-prijevoda"]], [0, 0]);
  assert.notDeepEqual((await list({ page: 2 })).rows[0], first.rows[0]);

  // The search needs no accents and reads the translations too.
  const [topic] = helpTopicIds;
  const { question } = helpTopics[topic];
  const found = async (q, show) =>
    (await list({ q, ...(show ? { show } : {}) })).rows.map((text) => text.built.bs);
  assert.deepEqual(await found("kako da VRATIM pristup nalogu"), [question]);
  const text = (await list({ q: question })).rows[0];
  assert.deepEqual(text.changed, {});
  assert.deepEqual(await found(text.built.tr), [question]);

  // New Bosnian words leave the other languages behind until they are written or said to hold.
  const { bs, en, de, ar, tr } = text.built;
  const words = { bs: "Kako da ponovo uđem u nalog?", en, de, ar, tr };
  const saved = await save({ source: bs, words, hold: false, expected: null });
  assert.deepEqual(saved.changed, { bs: words.bs });
  assert.deepEqual(saved.built, text.built);
  const counts = async () => {
    const page = await list();
    return [page.counts.izmijenjeni, page.counts["bez-prijevoda"]];
  };
  assert.deepEqual(await counts(), [1, 1]);
  assert.equal((await readContent(client)).untranslated, 1);
  assert.deepEqual(await found("ponovo uđem", "bez-prijevoda"), [bs]);
  const help = await readHelp(client);
  assert.deepEqual(
    help.map((item) => item.id),
    helpTopicIds,
  );
  assert.equal(help[0].question.changed.bs, words.bs);
  assert.equal(help[0].answer.updatedAt, null);

  // A second tab with the older text writes over nothing.
  await assert.rejects(
    save({ source: bs, words, hold: true, expected: null }),
    refused(409, "TEXT_CHANGED"),
  );
  const held = await save({ source: bs, words, hold: true, expected: saved.updatedAt });
  assert.deepEqual(held.changed, words);
  assert.deepEqual(await counts(), [1, 0]);

  // Emptied fields and the built words return the text to the built one, and its row goes away.
  const back = await save({
    source: bs,
    words: { bs, en: " ", de: "", ar, tr },
    hold: true,
    expected: held.updatedAt,
  });
  assert.deepEqual(back, text);
  assert.equal((await client.query("SELECT 1 FROM content_text")).rowCount, 0);

  // Only a text of the website, in words that can stand in its place.
  const counted = (await list({ q: "{count}" })).rows[0].built;
  const sent = (source, change) => ({
    source: source.bs,
    words: { ...source, ...change },
    hold: false,
    expected: null,
  });
  for (const body of [
    sent(counted, { en: "No number" }),
    sent(text.built, { bs: "Zdravo {name}" }),
    sent(text.built, { de: "x".repeat(1201) }),
    sent(text.built, { ar: "\u0000" }),
    { ...sent(text.built, {}), words: { bs: "Samo bosanski" } },
  ])
    await assert.rejects(save(body), refused(400, "INVALID_INPUT"));
  for (const source of ["Tekst kojeg nema", "constructor", communityRules[0], null])
    await assert.rejects(
      save({ source, words, hold: false, expected: null }),
      refused(404, "NOT_FOUND"),
    );
  await assert.rejects(save(null), refused(404, "NOT_FOUND"));
  assert.deepEqual(await found(communityRules[0]), []);

  assert.deepEqual(readTranslationRequest({ source: bs, bs: " Novo " }), {
    source: bs,
    bs: "Novo",
  });
  assert.throws(
    () => readTranslationRequest({ source: bs, bs: "" }),
    refused(400, "INVALID_INPUT"),
  );
  assert.throws(() => readTranslationRequest({ source: "x", bs: "y" }), refused(404, "NOT_FOUND"));
}
