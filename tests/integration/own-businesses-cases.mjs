import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readOwnBusinesses } from "../../src/lib/own-businesses.ts";

/** "Moje djelatnosti" on a computer: a row's views this week and the numbers beside the list. */
export async function testOwnBusinesses(t, { pool, directory, owner, member, other, categoryId }) {
  await t.test(
    "the member's own list brings this week's views and that account's parts, offers, rating and reels",
    async () => {
      const read = async (actor, input) => {
        const list = await directory.listOwn(actor.headers, input);
        const summary = readOwnBusinesses(list.summary);
        assert.ok(summary);
        return { summary, week: new Map(list.items.map((item) => [item.id, item.weekViews])) };
      };
      // Earlier cases leave both accounts businesses of their own: only the difference is judged.
      const before = (await read(other)).summary,
        membersBefore = (await read(member)).summary;
      const made = [];
      const business = async (title, status, holder = other) => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO directory_business(id,title,owner_user_id,category_id,status,published_at,archived_at)
           VALUES($1,$2,$3,$4,$5,CASE WHEN $5='published' THEN now() END,CASE WHEN $5='archived' THEN now() END)`,
          [id, title, holder.user.id, categoryId, status],
        );
        made.push(id);
        return id;
      };
      try {
        const first = await business("Lista prva", "published"),
          second = await business("Lista druga", "published"),
          draft = await business("Lista nacrt", "draft");
        await business("Lista na pregledu", "pending");
        const archived = await business("Lista arhiva", "archived"),
          removed = await business("Lista uklonjena", "archived"),
          foreign = await business("Tuđa", "published", member);
        await pool.query(
          "UPDATE directory_business SET deleted_at=now(),deleted_by=owner_user_id WHERE id=$1",
          [removed],
        );

        // The week begins on Monday in Sarajevo: Sunday's views stay out, whatever day it is.
        const monday = "date_trunc('week', now() AT TIME ZONE 'Europe/Sarajevo')::date";
        for (const [id, day, views] of [
          [first, monday, 7],
          [first, `${monday}-1`, 100],
          [archived, monday, 3],
          [foreign, monday, 1000],
        ])
          await pool.query(
            `INSERT INTO business_view_day(business_id,day,views) VALUES($1,${day},$2)`,
            [id, views],
          );
        const today = "(now() AT TIME ZONE 'Europe/Sarajevo')::date";
        for (const [id, from, to, ended] of [
          [first, 0, 0, null],
          [second, -3, 4, "now()"],
          [second, 1, 9, null],
          [second, -9, -1, null],
          [draft, -1, 1, null],
          [archived, -1, 1, null],
          [foreign, -1, 1, null],
        ])
          await pool.query(
            `INSERT INTO business_offer(id,business_id,title,kind,value,repeat,starts_on,ends_on,ended_at,code_key)
             VALUES($1,$2,'Popust','percent',10,'once',${today}+$3::int,${today}+$4::int,${ended},$5)`,
            [randomUUID(), id, from, to, randomBytes(32)],
          );
        for (const [id, author, rating] of [
          [first, member, 4],
          [first, owner, 1],
          [second, member, 5],
          [draft, member, 1],
          [foreign, other, 1],
        ])
          await pool.query(
            `INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version)
             VALUES($1,$2,$3,$4,'Uredno, brzo i ljubazno, preporuka za sve.',current_date,1)`,
            [randomUUID(), id, author.user.id, rating],
          );
        // One of them is hidden by the administration.
        await pool.query(
          "UPDATE business_review SET hidden=true,version=version+1 WHERE business_id=$1 AND author_user_id=$2",
          [first, owner.user.id],
        );
        await pool.query(
          `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,has_poster)
           VALUES($1,$2,$3,'Clip','pending',32,3000,false)`,
          [randomUUID(), first, other.user.id],
        );

        const { summary, week } = await read(other);
        assert.deepEqual(
          [first, second, draft, archived, removed, foreign].map((id) => week.get(id)),
          [7, 0, 0, undefined, undefined, undefined],
        );
        assert.deepEqual(summary, {
          published: before.published + 2,
          drafts: before.drafts + 2,
          archived: before.archived + 1,
          offers: before.offers + 1,
          reviews: { count: before.reviews.count + 2, sum: before.reviews.sum + 9 },
          reels: { ...summary.reels, used: before.reels.used + 1 },
        });
        // The archive is another page of the same list; the numbers beside it do not change.
        const archive = await read(other, { status: "archived" });
        assert.equal(archive.week.get(archived), 3);
        assert.equal(archive.week.has(removed), false);
        assert.deepEqual(archive.summary, summary);
        // The other member's own numbers move by that member's own business alone.
        const members = (await read(member)).summary;
        assert.deepEqual(
          [members.published, members.drafts, members.archived, members.offers, members.reels.used],
          [
            membersBefore.published + 1,
            membersBefore.drafts,
            membersBefore.archived,
            membersBefore.offers + 1,
            membersBefore.reels.used,
          ],
        );
      } finally {
        for (const table of [
          "business_offer",
          "business_review",
          "business_reel",
          "business_view_day",
        ])
          await pool.query(`DELETE FROM ${table} WHERE business_id=ANY($1::uuid[])`, [made]);
        await pool.query("DELETE FROM directory_business WHERE id=ANY($1::uuid[])", [made]);
      }
      assert.deepEqual((await read(other)).summary, before);
    },
  );
}
