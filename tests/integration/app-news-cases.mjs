import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eraseAccountRows } from "../../src/server/account-erasure.ts";
import {
  createAppNewsHttpHandler,
  createAppNewsStore,
  exportAppNewsSeen,
} from "../../src/server/app-news.ts";

/**
 * "Novosti u aplikaciji" (migration 0097) on the directory suite's isolated schema: written and
 * published by the administration alone, shown to a signed-in account once, the newest only,
 * never to an account younger than the announcement and never after its last day. Every text
 * here is an example ("Primjer"). Run while `owner` still holds the administrator's role.
 */
export async function testAppNews(t, { auth, pool, owner, member, other, baseURL }) {
  const store = createAppNewsStore(auth, pool);
  const count = async (table) =>
    (await pool.query(`SELECT count(*)::integer AS n FROM ${table}`)).rows[0].n;
  /** The headers of a page drawn for this account: closing names the account. */
  const as = (actor) => {
    const headers = new Headers(actor.headers);
    headers.set("X-AhiBizz-Account-ID", actor.user.id);
    return headers;
  };
  const input = (change = {}) => ({
    title: "Primjer: nova karta",
    body: "Primjer: karta sada pokazuje djelatnosti u tvojoj blizini.",
    button: null,
    showsUntil: null,
    translations: {},
    ...change,
  });
  const shown = async (actor, locale = "bs") =>
    (await store.current(actor.headers, locale))?.news ?? null;
  const publish = async (change = {}) => {
    const { id } = await store.save(owner.headers, input(change));
    await store.publish(owner.headers, id);
    return id;
  };
  const day = async (offset) =>
    (
      await pool.query(
        "SELECT ((now() AT TIME ZONE 'Europe/Sarajevo')::date + $1::integer)::text AS day",
        [offset],
      )
    ).rows[0].day;
  const article = "primjer-najava-qa";

  try {
    await t.test(
      "a member and a guest cannot read the list or write, and nothing is written",
      async () => {
        const some = randomUUID();
        for (const [headers, status] of [
          [member.headers, 403],
          [new Headers(), 401],
        ]) {
          const refused = (error) => error.status === status;
          await assert.rejects(store.list(headers), refused);
          await assert.rejects(store.save(headers, input()), refused);
          await assert.rejects(store.publish(headers, some), refused);
          await assert.rejects(store.withdraw(headers, some), refused);
          await assert.rejects(store.remove(headers, some), refused);
        }
        await assert.rejects(store.save(member.headers, input()), { code: "OWNER_REQUIRED" });
        // A guest is shown nothing and marks nothing.
        await assert.rejects(store.current(new Headers(), "bs"), { status: 401 });
        await assert.rejects(
          store.seen(new Headers({ "X-AhiBizz-Account-ID": member.user.id }), some),
          { status: 401 },
        );
        assert.equal(await count("app_news"), 0);
        assert.equal(await count("app_news_seen"), 0);
      },
    );

    await t.test(
      "the table keeps a path of the app, a whole button and the order of states",
      async () => {
        const insert = (columns) => {
          const row = { id: randomUUID(), title: "Primjer QA", body: "Primjer QA.", ...columns };
          const names = Object.keys(row);
          return pool.query(
            `INSERT INTO app_news (${names.join(",")}) VALUES (${names.map((_, i) => `$${i + 1}`)})`,
            Object.values(row),
          );
        };
        for (const columns of [
          { button_label: "Otvori", button_target: "https://evil.invalid" },
          { button_label: "Otvori", button_target: "//evil.invalid" },
          { button_label: "Otvori", button_target: "/\\evil.invalid" },
          { button_label: "Otvori", button_target: "javascript:alert(1)" },
          { button_label: "Otvori" },
          { button_target: "/mapa" },
          { status: "published" },
          { published_at: new Date() },
          { status: "withdrawn", published_at: new Date() },
          { status: "posted" },
          { title: "P" },
          { body: "t".repeat(501) },
        ])
          await assert.rejects(insert(columns), { code: "23514" }, JSON.stringify(columns));
        const id = randomUUID();
        await pool.query(
          "INSERT INTO app_news (id,title,body) VALUES ($1,'Primjer QA','Primjer.')",
          [id],
        );
        await assert.rejects(
          pool.query(
            "INSERT INTO app_news_translation (news_id,locale,title,body) VALUES ($1,'fr','Exemple','Exemple.')",
            [id],
          ),
          { code: "23514" },
        );
        await pool.query("DELETE FROM app_news WHERE id=$1", [id]);
        assert.equal(await count("app_news"), 0);
        // The mark is one row an account, and names no device and no session.
        const columns = (
          await pool.query(
            "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='app_news_seen' ORDER BY ordinal_position",
          )
        ).rows.map((row) => row.column_name);
        assert.deepEqual(columns, ["user_id", "seen_through", "news_id", "seen_at"]);
      },
    );

    let first;
    await t.test(
      "a draft reaches nobody; once published, an account sees it until it closes it, then never again",
      async () => {
        ({ id: first } = await store.save(owner.headers, input()));
        assert.equal(await shown(member), null);
        assert.equal(await shown(other), null);
        // A draft is not closed either: nothing to mark.
        await assert.rejects(store.seen(as(member), first), { code: "NEWS_NOT_FOUND" });
        await store.publish(owner.headers, first);
        const seen = await shown(member);
        assert.deepEqual(seen, {
          id: first,
          title: "Primjer: nova karta",
          body: "Primjer: karta sada pokazuje djelatnosti u tvojoj blizini.",
          button: null,
        });
        // Reading is not seeing: it stays until she closes it, however often the app is opened.
        assert.equal((await shown(member))?.id, first);
        assert.equal(await count("app_news_seen"), 0);
        // Closing names the account the page was drawn for.
        await assert.rejects(store.seen(member.headers, first), {
          code: "ACCOUNT_IDENTITY_CHANGED",
        });
        const wrong = new Headers(member.headers);
        wrong.set("X-AhiBizz-Account-ID", other.user.id);
        await assert.rejects(store.seen(wrong, first), { code: "ACCOUNT_IDENTITY_CHANGED" });
        assert.equal(await count("app_news_seen"), 0);
        await store.seen(as(member), first);
        // For the account, so on every device of hers; closing twice changes nothing.
        assert.equal(await shown(member), null);
        await store.seen(as(member), first);
        assert.deepEqual((await pool.query("SELECT user_id, news_id FROM app_news_seen")).rows, [
          { user_id: member.user.id, news_id: first },
        ]);
        // Another account has not closed it.
        assert.equal((await shown(other))?.id, first);
        // Changing a published announcement does not bring it back to who has closed it.
        await store.save(owner.headers, {
          ...input({ title: "Primjer: karta, dopunjeno" }),
          id: first,
        });
        assert.equal(await shown(member), null);
        assert.equal((await shown(other))?.title, "Primjer: karta, dopunjeno");
      },
    );

    let second;
    let third;
    await t.test(
      "only the newest is shown, and closing it marks every older one as seen",
      async () => {
        second = await publish({ title: "Primjer: druga najava" });
        third = await publish({ title: "Primjer: treća najava" });
        // `other` has closed none of the three: she is shown the newest, one at an opening.
        assert.equal((await shown(other))?.id, third);
        await store.seen(as(other), third);
        assert.equal(await shown(other), null);
        // `member` closed the first only: the newest again, and the second never comes up.
        assert.equal((await shown(member))?.id, third);
        await store.seen(as(member), third);
        assert.equal(await shown(member), null);
        // A device that was late closes an older one: the mark does not move back.
        await store.seen(as(member), second);
        assert.equal(await shown(member), null);
        assert.equal(
          (await pool.query("SELECT news_id FROM app_news_seen WHERE user_id=$1", [member.user.id]))
            .rows[0].news_id,
          third,
        );
      },
    );

    await t.test("an account does not get what was published before it registered", async () => {
      await pool.query("DELETE FROM app_news_seen WHERE user_id=$1", [other.user.id]);
      assert.equal((await shown(other))?.id, third);
      // As if `other` had registered just now: everything published so far is older than her.
      const { createdAt } = (
        await pool.query('SELECT "createdAt" FROM auth_user WHERE id=$1', [other.user.id])
      ).rows[0];
      await pool.query('UPDATE auth_user SET "createdAt"=clock_timestamp() WHERE id=$1', [
        other.user.id,
      ]);
      try {
        assert.equal(await shown(other), null);
        assert.equal(await count("app_news_seen"), 1);
        // What is published after her registration reaches her.
        const later = await publish({ title: "Primjer: poslije registracije" });
        assert.equal((await shown(other))?.id, later);
        await store.withdraw(owner.headers, later);
      } finally {
        await pool.query('UPDATE auth_user SET "createdAt"=$2 WHERE id=$1', [
          other.user.id,
          createdAt,
        ]);
      }
    });

    await t.test("the last day ends the showing, and a passed one is not published", async () => {
      const today = await day(0);
      const yesterday = await day(-1);
      const { id: late } = await store.save(owner.headers, input({ showsUntil: yesterday }));
      await assert.rejects(store.publish(owner.headers, late), { code: "NEWS_EXPIRED" });
      assert.equal(
        (await pool.query("SELECT status FROM app_news WHERE id=$1", [late])).rows[0].status,
        "draft",
      );
      await store.save(owner.headers, {
        ...input({ title: "Primjer: do danas", showsUntil: today }),
        id: late,
      });
      await store.publish(owner.headers, late);
      // Through its last day it is shown.
      assert.equal((await shown(member))?.id, late);
      // The day after, it is not, and an older one closed before does not come back in its place.
      await pool.query("UPDATE app_news SET shows_until=$2::date WHERE id=$1", [late, yesterday]);
      assert.equal(await shown(member), null);
      const listed = (await store.list(owner.headers)).news.find((news) => news.id === late);
      assert.equal(listed.status, "published");
      assert.equal(listed.showsUntil, yesterday);
      await store.withdraw(owner.headers, late);
    });

    await t.test(
      "a reader gets her language when there is a translation, and the button only while its page is public",
      async () => {
        await pool.query(
          `INSERT INTO blog_article (slug,category,title,excerpt,body,published_at)
           VALUES ($1,'novosti','Primjer QA članak','Primjer: kratak opis članka za provjeru.',
                   'Primjer: tekst članka koji služi samo za provjeru dugmeta najave.',now())`,
          [article],
        );
        const missing = `/djelatnosti/${randomUUID()}`;
        for (const target of [missing, "/blog/nema-takvog-clanka"])
          await assert.rejects(
            store.save(owner.headers, input({ button: { label: "Otvori", target } })),
            { code: "TARGET_NOT_FOUND" },
          );
        for (const target of ["https://evil.invalid", "//evil.invalid", "/administracija"])
          await assert.rejects(
            store.save(owner.headers, input({ button: { label: "Otvori", target } })),
            { code: "INVALID_REQUEST" },
          );
        const id = await publish({
          title: "Primjer: novi članak",
          button: { label: "Pročitaj", target: `/blog/${article}` },
          translations: {
            en: { title: "Example: a new article", body: "Example: read it.", button: "Read" },
            ar: { title: "مثال: مقالة جديدة", body: "مثال: اقرأها.", button: null },
          },
        });
        assert.deepEqual(await shown(member, "en"), {
          id,
          title: "Example: a new article",
          body: "Example: read it.",
          button: { label: "Read", target: `/blog/${article}` },
        });
        // Arabic has its text but no word for the button: the Bosnian one stands in.
        assert.deepEqual((await shown(member, "ar"))?.button, {
          label: "Pročitaj",
          target: `/blog/${article}`,
        });
        // No German translation: the Bosnian text.
        assert.equal((await shown(member, "de"))?.title, "Primjer: novi članak");
        const admin = (await store.list(owner.headers)).news.find((news) => news.id === id);
        assert.deepEqual(Object.keys(admin.translations).sort(), ["ar", "en"]);
        // The article is taken back: the announcement stays, its button goes.
        await pool.query("UPDATE blog_article SET published_at=NULL WHERE slug=$1", [article]);
        assert.equal((await shown(member))?.button, null);
        await pool.query("UPDATE blog_article SET published_at=now() WHERE slug=$1", [article]);
        assert.equal((await shown(member))?.button?.target, `/blog/${article}`);
        await store.withdraw(owner.headers, id);
      },
    );

    await t.test(
      "a withdrawn announcement is shown to nobody and changed no more; only a draft is deleted",
      async () => {
        await pool.query("DELETE FROM app_news_seen");
        assert.equal((await shown(member))?.id, third);
        await store.withdraw(owner.headers, third);
        // The newest that is left; withdrawing does not mark anything as seen.
        assert.equal((await shown(member))?.id, second);
        await assert.rejects(store.save(owner.headers, { ...input(), id: third }), {
          code: "NEWS_STATE",
        });
        await assert.rejects(store.publish(owner.headers, third), { code: "NEWS_STATE" });
        await assert.rejects(store.withdraw(owner.headers, third), { code: "NEWS_STATE" });
        await assert.rejects(store.remove(owner.headers, third), { code: "NEWS_STATE" });
        await assert.rejects(store.remove(owner.headers, second), { code: "NEWS_STATE" });
        // A form opened before somebody else changed the announcement does not overwrite it.
        const before = (await store.list(owner.headers)).news.find((news) => news.id === second);
        await pool.query(
          "UPDATE app_news SET updated_at=clock_timestamp() + interval '1 second' WHERE id=$1",
          [second],
        );
        await assert.rejects(
          store.save(owner.headers, {
            ...input({ title: "Primjer: zakašnjela izmjena" }),
            id: second,
            expectedVersion: before.version,
          }),
          { code: "NEWS_CHANGED" },
        );
        await assert.rejects(store.withdraw(owner.headers, second, before.version), {
          code: "NEWS_CHANGED",
        });
        assert.equal((await shown(member))?.title, "Primjer: druga najava");
        const { id: draft } = await store.save(
          owner.headers,
          input({ translations: { tr: { title: "Örnek", body: "Örnek: harita.", button: null } } }),
        );
        await assert.rejects(store.remove(member.headers, draft), { code: "OWNER_REQUIRED" });
        await store.remove(owner.headers, draft);
        await store.remove(owner.headers, draft);
        assert.equal(
          (
            await pool.query(
              "SELECT count(*)::integer AS n FROM app_news_translation WHERE news_id=$1",
              [draft],
            )
          ).rows[0].n,
          0,
        );
        assert.equal(
          (await store.list(owner.headers)).news.some((news) => news.id === draft),
          false,
        );
      },
    );

    await t.test(
      "closing comes from the app's own origin and marks the caller's account",
      async () => {
        const http = createAppNewsHttpHandler({ store, baseURL });
        const post = (actor, { origin = baseURL, account = actor?.user.id, id = second } = {}) => {
          const headers = new Headers(actor?.headers);
          headers.set("origin", origin);
          headers.set("content-type", "application/json");
          if (account) headers.set("X-AhiBizz-Account-ID", account);
          return http(
            new Request(`${baseURL}/api/app-news/seen`, {
              method: "POST",
              headers,
              body: JSON.stringify({ id }),
            }),
          );
        };
        for (const [response, status, code] of [
          [await post(member, { origin: "https://evil.invalid" }), 403, "INVALID_ORIGIN"],
          [await post(null, { account: member.user.id }), 401, "AUTHENTICATION_REQUIRED"],
          [await post(member, { account: other.user.id }), 401, "ACCOUNT_IDENTITY_CHANGED"],
          [await post(member, { id: randomUUID() }), 404, "NEWS_NOT_FOUND"],
        ]) {
          assert.equal(response.status, status, code);
          assert.equal((await response.json()).code, code);
          assert.equal(response.headers.get("Cache-Control"), "private, no-store");
        }
        assert.equal(await count("app_news_seen"), 0);
        const closed = await post(member);
        assert.equal(closed.status, 200);
        assert.deepEqual(await closed.json(), { seen: true });
        assert.equal(await shown(member), null);
        assert.equal((await shown(other))?.id, second);
      },
    );

    await t.test(
      "the export names the last announcement closed, and erasure deletes the mark",
      async () => {
        const exported = await exportAppNewsSeen(pool, member.user.id);
        assert.equal(exported.announcement, "Primjer: druga najava");
        assert.ok(exported.closedAt instanceof Date);
        assert.equal(await exportAppNewsSeen(pool, other.user.id), null);
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          // The erasure itself, in a transaction that is rolled back below.
          await eraseAccountRows(
            client,
            { id: member.user.id, email: member.user.email },
            randomUUID(),
            owner.user.id,
            null,
          );
          assert.equal(
            (
              await client.query(
                "SELECT count(*)::integer AS n FROM app_news_seen WHERE user_id=$1",
                [member.user.id],
              )
            ).rows[0].n,
            0,
          );
        } finally {
          await client.query("ROLLBACK");
          client.release();
        }
        assert.equal(await count("app_news_seen"), 1);
        // Nothing of money, mail, push or marks stands in the three tables.
        const columns = (
          await pool.query(
            "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name IN ('app_news','app_news_translation','app_news_seen')",
          )
        ).rows.map((row) => row.column_name);
        for (const column of columns)
          assert.doesNotMatch(
            column,
            /price|amount|payment|package|credit|mail|push|badge/,
            column,
          );
      },
    );
  } finally {
    await pool.query("DELETE FROM app_news_seen");
    await pool.query("DELETE FROM app_news");
    await pool.query("DELETE FROM blog_article WHERE slug=$1", [article]);
  }
}
