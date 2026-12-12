import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import type { Pool } from "pg";
import { accountReturnPath } from "../src/lib/account-return";
import { adminReturnPath, appNewsPath } from "../src/lib/admin-navigation";
import { adminGroupOf, adminMenuGroups } from "../src/lib/admin-tabs";
import {
  type AppNewsInput,
  appNewsChrome,
  appNewsFields,
  appNewsNotice,
  appNewsOtherTarget,
  appNewsState,
  appNewsTargetOffered,
  appNewsTargets,
  appNewsText,
  readAppNewsDay,
  readAppNewsInput,
  readAppNewsTarget,
  sarajevoDay,
} from "../src/lib/app-news";
import { catalog } from "../src/lib/i18n/catalog";
import { membershipPath } from "../src/lib/packages";
import {
  createAppNewsHttpHandler,
  createAppNewsStore,
  currentAppNewsSql,
  markAppNewsSeenSql,
} from "../src/server/app-news";
import type { AuthService } from "../src/server/auth/service";

// Every announcement here is an example ("Primjer"), never a real one.
const business = "2db05320-d43a-442b-bde9-c8731f79cd7e";
const news = "b4c1f0e4-6b0e-4c55-9d43-3c3b0a1d2e3f";
const origin = "https://ahibizz.com";
const good = {
  title: "Primjer: nova karta",
  body: "Primjer: karta sada pokazuje djelatnosti u tvojoj blizini.",
  button: "Otvori kartu",
  target: "/mapa",
  targetPath: "",
  showsUntil: "2026-12-31",
};
const read = (change: Record<string, unknown> = {}) => readAppNewsInput({ ...good, ...change });
const fields = (change: Record<string, unknown>) => {
  const result = read(change);
  return result.ok ? [] : result.fields;
};

test("a whole form is read: Bosnian text, the button with its page, the last day", () => {
  const result = read({
    title: "  Primjer:   nova karta ",
    body: "Prvi red.\r\n\r\n\r\n\r\nDrugi   red.  ",
    title_en: "Example: the new map",
    body_en: "Example: the map now shows businesses near you.",
    button_en: "Open the map",
  });
  assert.ok(result.ok);
  assert.deepEqual(result.value, {
    title: "Primjer: nova karta",
    // Line breaks stay, at most one empty line between two paragraphs.
    body: "Prvi red.\n\nDrugi red.",
    button: { label: "Otvori kartu", target: "/mapa" },
    showsUntil: "2026-12-31",
    translations: {
      en: {
        title: "Example: the new map",
        body: "Example: the map now shows businesses near you.",
        button: "Open the map",
      },
    },
  });
  // No button and no last day: both are optional.
  const bare = read({ button: "", target: "", showsUntil: "" });
  assert.ok(bare.ok);
  assert.equal(bare.value.button, null);
  assert.equal(bare.value.showsUntil, null);
});

test("a button leads only to a page of this app, never to another address", () => {
  for (const { path } of appNewsTargets) {
    assert.equal(readAppNewsTarget(path), path, path);
    // The table's own guard (migration 0097) lets the same paths through.
    assert.match(path, /^\/[a-z0-9][A-Za-z0-9/?&=_-]*$/, path);
    // None is a step of signing in, registering or paying, and none is the administration.
    assert.doesNotMatch(
      path,
      /^\/(prijava|registracija|lozinka|administracija|sadrzaj|api|uskoro|placanje)/,
      path,
    );
    // Each is a page that exists; a part of the account is one the account knows.
    const [page = "", query] = path.split("?");
    assert.ok(
      ["(public)", "(viewer)", "(otvoreno)"].some((group) =>
        existsSync(join("src/app", group, page, "page.tsx")),
      ),
      path,
    );
    if (query) assert.equal(accountReturnPath(path), path, path);
    // The Play edition has no "Članarine": there the announcement keeps its text, not the button.
    assert.equal(appNewsTargetOffered(path, false), true, path);
    assert.equal(appNewsTargetOffered(path, true), path !== membershipPath, path);
  }
  for (const outside of [
    "https://evil.example/pocetna",
    "http://ahibizz.com/pocetna",
    "//evil.example",
    "//evil.example/pocetna",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "mailto:netko@primjer.ba",
    "pocetna",
    "/pocetna/../administracija",
    "/pocetna?nastavi=https://evil.example",
    "/pocetna#x",
    "/administracija",
    "/administracija/novosti",
    "/prijava",
    "/registracija",
    "/api/auth/sign-out",
    "/nalog?odjeljak=nepoznato",
    "/mapa /pocetna",
    `/blog/${"a".repeat(81)}`,
    "/blog/Naslov_Clanka",
    `/djelatnosti/${business}x`,
    `/djelatnosti/${business}/uredi`,
    `/${"a".repeat(300)}`,
    "",
    null,
    42,
  ])
    assert.equal(readAppNewsTarget(outside), null, String(outside));
  // One business or one article, with whatever followed its address dropped.
  assert.equal(
    readAppNewsTarget(`/djelatnosti/${business.toUpperCase()}?mjesto=sarajevo`),
    `/djelatnosti/${business}`,
  );
  assert.equal(
    readAppNewsTarget("/blog/kako-dodati-djelatnost#korak-2"),
    "/blog/kako-dodati-djelatnost",
  );
  // A link copied from the app's own address bar loses its origin; another host never does.
  assert.equal(readAppNewsTarget(`${origin}/pretraga`, origin), "/pretraga");
  assert.equal(
    readAppNewsTarget(`${origin}/djelatnosti/${business}`, origin),
    `/djelatnosti/${business}`,
  );
  for (const trick of [
    `${origin}.evil.example/pretraga`,
    `${origin}@evil.example/pretraga`,
    `${origin}//evil.example`,
    "https://evil.example/pretraga",
  ])
    assert.equal(readAppNewsTarget(trick, origin), null, trick);
  assert.equal(readAppNewsTarget(`${origin}/pretraga`), null);

  // In the form: the words and the page go together, and "druga" reads the pasted link.
  assert.deepEqual(fields({ target: "" }), ["target"]);
  assert.deepEqual(fields({ button: "" }), ["button"]);
  assert.deepEqual(fields({ target: "https://evil.example" }), ["target"]);
  assert.deepEqual(fields({ target: appNewsOtherTarget, targetPath: "/administracija" }), [
    "target",
  ]);
  const other = readAppNewsInput(
    { ...good, target: appNewsOtherTarget, targetPath: `${origin}/djelatnosti/${business}` },
    origin,
  );
  assert.ok(other.ok);
  assert.deepEqual(other.value.button, {
    label: "Otvori kartu",
    target: `/djelatnosti/${business}`,
  });
});

test("every field keeps the table's bounds, and a translation is whole or absent", () => {
  const emoji = String.fromCodePoint(0x1f4e3);
  assert.deepEqual(fields({ title: "" }), ["title"]);
  assert.deepEqual(fields({ title: "A" }), ["title"]);
  assert.deepEqual(fields({ title: emoji.repeat(61) }), ["title"]);
  assert.deepEqual(fields({ title: emoji.repeat(60) }), []);
  assert.deepEqual(fields({ title: "Primjer\nnaslov" }), ["title"]);
  assert.deepEqual(fields({ title: `Primjer${String.fromCodePoint(0x202e)}` }), ["title"]);
  assert.deepEqual(fields({ title: 7 }), ["title"]);
  assert.deepEqual(fields({ body: "" }), ["body"]);
  assert.deepEqual(fields({ body: "t".repeat(501) }), ["body"]);
  assert.deepEqual(fields({ body: "t".repeat(500) }), []);
  assert.deepEqual(fields({ body: `Primjer${String.fromCodePoint(0x200b)}` }), ["body"]);
  assert.deepEqual(fields({ button: "x" }), ["button"]);
  assert.deepEqual(fields({ button: "d".repeat(31) }), ["button"]);
  for (const day of ["31.12.2026", "2026-02-30", "2025-12-31", "sutra", "2026-13-01"])
    assert.deepEqual(fields({ showsUntil: day }), ["showsUntil"], day);
  assert.equal(readAppNewsDay("2028-02-29"), "2028-02-29");
  assert.equal(readAppNewsDay("2027-02-29"), null);
  // Half a translation is refused, by the name of its language.
  assert.deepEqual(fields({ title_de: "Beispiel" }), ["de"]);
  assert.deepEqual(fields({ body_tr: "Örnek: harita." }), ["tr"]);
  assert.deepEqual(fields({ title_ar: "مثال", body_ar: "مثال: الخريطة." }), ["ar"]);
  // Without a button the translation needs no button text, and one that was typed is left out.
  const plain = read({
    button: "",
    target: "",
    title_ar: "مثال",
    body_ar: "مثال: الخريطة.",
    button_ar: "افتح",
  });
  assert.ok(plain.ok);
  assert.deepEqual(plain.value.translations, {
    ar: { title: "مثال", body: "مثال: الخريطة.", button: null },
  });
  assert.deepEqual(fields({ title: "", body: "", target: "x", title_en: "Only a title" }), [
    "title",
    "body",
    "target",
    "en",
  ]);
  assert.deepEqual(appNewsFields("title,target,price,ar"), ["title", "target", "ar"]);
  assert.equal(appNewsNotice("objavljeno"), "objavljeno");
  assert.equal(appNewsNotice("toString"), null);
});

test("a reader gets her translation when there is one, and the Bosnian text otherwise", () => {
  const result = read({
    title_en: "Example: the new map",
    body_en: "Example: the map shows more.",
    button_en: "Open the map",
  });
  assert.ok(result.ok);
  assert.deepEqual(appNewsText(result.value, "en"), {
    title: "Example: the new map",
    body: "Example: the map shows more.",
    button: { label: "Open the map", target: "/mapa" },
  });
  for (const locale of ["bs", "de", "ar", "tr"] as const)
    assert.deepEqual(appNewsText(result.value, locale), {
      title: good.title,
      body: good.body,
      button: { label: "Otvori kartu", target: "/mapa" },
    });
});

test("the last day is a day on Sarajevo's clock, and a passed one ends the showing", () => {
  // 23:30 UTC on the 11th is already the 12th in Sarajevo.
  assert.equal(sarajevoDay(new Date("2026-12-11T23:30:00Z")), "2026-12-12");
  assert.equal(sarajevoDay(new Date("2027-07-01T21:59:00Z")), "2027-07-01");
  assert.equal(sarajevoDay(new Date("2027-07-01T22:00:00Z")), "2027-07-02");
  const state = (status: "draft" | "published" | "withdrawn", showsUntil: string | null) =>
    appNewsState({ status, showsUntil }, "2026-12-12");
  assert.equal(state("published", null), "published");
  assert.equal(state("published", "2026-12-12"), "published");
  assert.equal(state("published", "2026-12-11"), "expired");
  assert.equal(state("draft", "2026-12-11"), "draft");
  assert.equal(state("withdrawn", null), "withdrawn");
});

test("a person is shown one announcement: published, newer than her account and than what she closed, within its day", () => {
  const sql = currentAppNewsSql.replace(/\s+/g, " ");
  assert.match(sql, /WHERE n\.status = 'published'/);
  // A new account does not get what was published before it registered.
  assert.match(sql, /AND n\.published_at > u\."createdAt"/);
  // Once: nothing at or before the mark of what the account has closed.
  assert.match(sql, /AND \(s\.user_id IS NULL OR n\.published_at > s\.seen_through\)/);
  assert.match(
    sql,
    /AND \(n\.shows_until IS NULL OR n\.shows_until >= \(now\(\) AT TIME ZONE 'Europe\/Sarajevo'\)::date\)/,
  );
  // The newest one only.
  assert.match(sql, /ORDER BY n\.published_at DESC, n\.id DESC LIMIT 1$/);
  assert.match(sql, /LEFT JOIN app_news_translation t ON t\.news_id = n\.id AND t\.locale = \$2/);
  // Closing marks the announcement and every older one, for the account, and never moves back.
  const mark = markAppNewsSeenSql.replace(/\s+/g, " ");
  assert.match(mark, /INSERT INTO app_news_seen \(user_id, seen_through, news_id\)/);
  assert.match(mark, /ON CONFLICT \(user_id\) DO UPDATE/);
  assert.match(mark, /WHERE app_news_seen\.seen_through < EXCLUDED\.seen_through$/);
});

test("the table holds only a path of the app, one mark an account, and nothing of money or mail", () => {
  const migration = readFileSync("db/migrations/0097_app_news.sql", "utf8");
  assert.match(migration, /button_target ~ '\^\/\[a-z0-9\]\[A-Za-z0-9\/\?&=_-\]\*\$'/);
  assert.match(migration, /CHECK \(\(button_label IS NULL\) = \(button_target IS NULL\)\)/);
  assert.match(migration, /CHECK \(\(status = 'draft'\) = \(published_at IS NULL\)\)/);
  assert.match(
    migration,
    /CREATE TABLE app_news_seen \(\s+user_id text PRIMARY KEY REFERENCES auth_user\(id\) ON DELETE CASCADE/,
  );
  const tables = migration.replace(/^\s*--.*$/gm, "");
  assert.doesNotMatch(tables, /price|amount|payment|credit|package|badge|image|_bam|_eur/i);
  // Nothing here sends an e-mail or a push notification, or touches payments.
  for (const file of [
    "src/server/app-news.ts",
    "src/app/(public)/administracija/novosti/page.tsx",
    "src/app/api/app-news/seen/route.ts",
    "src/components/app-news/AppNewsSlot.tsx",
    "src/components/app-news/AppNewsSheet.tsx",
  ])
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /from "[^"]*(mail|push|notification|billing|credits|dodo)[^"]*"/i,
      file,
    );
  // Erasing an account deletes its mark; the export names it.
  assert.match(
    readFileSync("src/server/account-erasure.ts", "utf8"),
    /DELETE FROM app_news_seen WHERE user_id=\$1/,
  );
  assert.match(readFileSync("src/server/account-export.ts", "utf8"), /exportAppNewsSeen\(/);
});

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

test("the announcement stands on the home and the account's first screen only, in the app's sheet", () => {
  // Never over signing in, registering, paying or sending a request: only these two draw it.
  const drawn = sources("src")
    .filter((path) => /<AppNewsSlot\b/.test(readFileSync(path, "utf8")))
    .sort();
  assert.deepEqual(drawn, [
    "src/app/(public)/nalog/page.tsx",
    "src/components/home/DirectoryHome.tsx",
  ]);
  assert.match(
    readFileSync("src/app/(public)/nalog/page.tsx", "utf8"),
    /initialSection === "overview" && \(\s*<Suspense fallback=\{null\}>\s*<AppNewsSlot \/>/,
  );
  const slot = readFileSync("src/components/app-news/AppNewsSlot.tsx", "utf8");
  // A guest carries no session: nothing is asked, nothing is drawn.
  assert.match(slot, /if \(!requestHeaders\.get\("cookie"\)\) return null;/);
  const sheet = readFileSync("src/components/app-news/AppNewsSheet.tsx", "utf8");
  // The fifth version's sheet: focus in and back, Escape, the title as the dialog's name.
  assert.match(sheet, /<Sheet\b[\s\S]*title=\{isolatedTitle\(news\.title\)\}/);
  assert.match(sheet, /document\.querySelector\("dialog\[open\]"\)/);
  assert.match(sheet, /"X-AhiBizz-Account-ID": actor/);
  assert.match(sheet, /keepalive: true/);
  // The announcement's own text is the administration's: it never goes through the catalogue.
  const card = readFileSync("src/components/app-news/AppNewsCard.tsx", "utf8");
  assert.doesNotMatch(card, /\bt\(news\./);
  assert.match(card, /href=\{news\.button\.target\}/);
  // The sheet's motion is the shared sheet's; reduced motion is the app's global rule.
  assert.doesNotMatch(
    readFileSync("src/components/app-news/app-news.module.css", "utf8"),
    /animation|transition|#[0-9a-f]{3,8}\b/i,
  );
});

test("the administration's screen is under Sadržaj, has its return path and every text is translated", () => {
  assert.equal(adminReturnPath(appNewsPath), appNewsPath);
  assert.equal(adminReturnPath(`${appNewsPath}/x`), null);
  const found = adminGroupOf(appNewsPath, new URLSearchParams());
  assert.equal(found?.group.id, "content");
  assert.equal(found?.current, appNewsPath);
  assert.ok(
    adminMenuGroups
      .find((group) => group.id === "content")
      ?.items.some((item) => item.href === appNewsPath),
  );
  for (const text of [
    "Novosti u aplikaciji",
    "Nova najava",
    "Objavi najavu",
    "Povuci najavu",
    "Obriši nacrt",
    "Pregled najave",
    "Prikazuj do",
    ...Object.values(appNewsChrome),
    ...appNewsTargets.map((target) => target.label),
  ])
    assert.ok(catalog[text], text);
  const page = readFileSync("src/app/(public)/administracija/novosti/page.tsx", "utf8");
  assert.match(
    page,
    /export default async function AppNewsPage[\s\S]*?\{\n {2}await requireOpen\(\);/,
  );
  // Every action is bound to the administrator who saw the page.
  assert.equal(
    page.match(/boundToOperator\(await headers\(\), form\.get\("operator"\)\)/g)?.length,
    3,
  );
});

type Script = {
  role: "owner" | "member";
  /** Rows the UPDATE of an announcement touches. */
  updated?: number;
  /** The announcement's version in the table; null, it is gone. */
  version?: string | null;
  /** Whether a draft with a passed last day stands behind a refused publish. */
  expired?: boolean;
  deleted?: number;
  targetExists?: boolean;
  current?: Record<string, unknown> | null;
  signedIn?: boolean;
};
function fixture(script: Script) {
  const statements: { text: string; values: unknown[] }[] = [];
  const auth = {
    api: {
      getSession: async () =>
        script.signedIn === false
          ? null
          : {
              session: { id: "session-1", userId: "user-1", token: "token-1" },
              user: { id: "user-1" },
            },
    },
  } as unknown as AuthService;
  const client = {
    async query(text: string, values: unknown[] = []) {
      statements.push({ text, values });
      const sql = text.replace(/\s+/g, " ").trim();
      if (/FROM auth_user WHERE id = \$1/.test(sql))
        return {
          rowCount: 1,
          rows: [
            {
              id: "user-1",
              name: "Primjer",
              email: "primjer@fixture.invalid",
              emailVerified: true,
              role: script.role,
              approval: "approved",
            },
          ],
        };
      if (/auth_session/.test(sql)) return { rowCount: 1, rows: [{ id: "session-1" }] };
      if (/FROM directory_business b|FROM blog_article a/.test(sql))
        return script.targetExists === false
          ? { rowCount: 0, rows: [] }
          : { rowCount: 1, rows: [{}] };
      if (/^UPDATE app_news n/.test(sql)) return { rowCount: script.updated ?? 1, rows: [] };
      if (/^DELETE FROM app_news n/.test(sql)) return { rowCount: script.deleted ?? 1, rows: [] };
      if (/AS version FROM app_news n WHERE n\.id = \$1$/.test(sql))
        return script.version === null
          ? { rowCount: 0, rows: [] }
          : { rowCount: 1, rows: [{ version: script.version ?? "1765540800000" }] };
      if (/^SELECT 1 FROM app_news n WHERE n\.id = \$1 AND n\.status = 'draft'/.test(sql))
        return { rowCount: script.expired ? 1 : 0, rows: [] };
      if (/^SELECT 1 FROM app_news n WHERE n\.id = \$1/.test(sql))
        return { rowCount: script.version === null ? 0 : 1, rows: [] };
      if (sql.startsWith("SELECT n.id, COALESCE(t.title, n.title) AS title"))
        return { rowCount: script.current ? 1 : 0, rows: script.current ? [script.current] : [] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const writes = () =>
    statements
      .filter(({ text }) => /^\s*(INSERT|UPDATE|DELETE)\b/.test(text))
      .map(({ text }) => text.replace(/\s+/g, " ").trim());
  return { store: createAppNewsStore(auth, pool), statements, writes };
}
const input = (change: Record<string, unknown> = {}): AppNewsInput => {
  const result = read(change);
  assert.ok(result.ok);
  return result.value;
};
const headers = () => new Headers({ "X-AhiBizz-Account-ID": "user-1" });
const refusedWith = (status: number, code: string) => (error: unknown) =>
  (error as { status?: number }).status === status && (error as { code?: string }).code === code;

test("only the administration writes, publishes, withdraws and deletes; a member and a guest change nothing", async () => {
  const member = fixture({ role: "member" });
  const denied = refusedWith(403, "OWNER_REQUIRED");
  await assert.rejects(member.store.list(headers()), denied);
  await assert.rejects(member.store.save(headers(), input()), denied);
  await assert.rejects(member.store.save(headers(), { ...input(), id: news }), denied);
  await assert.rejects(member.store.publish(headers(), news), denied);
  await assert.rejects(member.store.withdraw(headers(), news), denied);
  await assert.rejects(member.store.remove(headers(), news), denied);
  assert.deepEqual(member.writes(), []);

  const guest = fixture({ role: "owner", signedIn: false });
  const unsigned = refusedWith(401, "AUTHENTICATION_REQUIRED");
  await assert.rejects(guest.store.list(new Headers()), unsigned);
  await assert.rejects(guest.store.save(new Headers(), input()), unsigned);
  await assert.rejects(guest.store.publish(new Headers(), news), unsigned);
  await assert.rejects(guest.store.current(new Headers(), "bs"), unsigned);
  await assert.rejects(guest.store.seen(headers(), news), unsigned);
  assert.deepEqual(guest.statements, []);

  const owner = fixture({ role: "owner" });
  const { id } = await owner.store.save(
    headers(),
    input({ title_en: "Example: map", body_en: "Example: more.", button_en: "Open" }),
  );
  assert.match(id, /^[0-9a-f-]{36}$/);
  const insert = owner.statements.find(({ text }) => /INSERT INTO app_news \(/.test(text));
  assert.ok(insert);
  // A new announcement is a draft: the table's default, and no publication time.
  assert.doesNotMatch(insert.text, /status|published_at/);
  assert.deepEqual(insert.values.slice(1), [
    good.title,
    good.body,
    "Otvori kartu",
    "/mapa",
    "2026-12-31",
    "user-1",
  ]);
  const translation = owner.statements.find(({ text }) =>
    /INSERT INTO app_news_translation/.test(text),
  );
  assert.deepEqual(translation?.values, [id, "en", "Example: map", "Example: more.", "Open"]);
  await owner.store.publish(headers(), id);
  await owner.store.withdraw(headers(), id);
  await owner.store.remove(headers(), id);
  // Nothing of mail, push, payments or marks is touched.
  assert.equal(owner.writes().length, 5);
  assert.ok(
    owner
      .writes()
      .every((text) => !/mail|push|notification|billing|credit|package|badge/i.test(text)),
  );
});

test("the store checks the button's page itself, whatever the form sent", async () => {
  const owner = fixture({ role: "owner" });
  for (const target of [
    "https://evil.example",
    "//evil.example",
    "/administracija",
    "/prijava",
    `${origin}/pretraga`,
  ])
    await assert.rejects(
      owner.store.save(headers(), { ...input(), button: { label: "Otvori", target } }),
      refusedWith(400, "INVALID_REQUEST"),
      target,
    );
  assert.deepEqual(owner.writes(), []);
  // A business or an article that is not there is no destination.
  const gone = fixture({ role: "owner", targetExists: false });
  for (const target of [`/djelatnosti/${business}`, "/blog/primjer-clanka"])
    await assert.rejects(
      gone.store.save(headers(), { ...input(), button: { label: "Otvori", target } }),
      refusedWith(404, "TARGET_NOT_FOUND"),
      target,
    );
  assert.deepEqual(gone.writes(), []);
  await assert.rejects(
    owner.store.publish(headers(), "1; DROP"),
    refusedWith(400, "INVALID_REQUEST"),
  );
  await assert.rejects(
    owner.store.save(headers(), { ...input(), id: news, expectedVersion: "x" }),
    refusedWith(400, "INVALID_REQUEST"),
  );
});

test("an announcement moves one way: draft, published, withdrawn; a stale form changes nothing", async () => {
  // Changed since the form was opened.
  const stale = fixture({ role: "owner", updated: 0, version: "1765540800000" });
  await assert.rejects(
    stale.store.save(headers(), { ...input(), id: news, expectedVersion: "1765540799000" }),
    refusedWith(409, "NEWS_CHANGED"),
  );
  await assert.rejects(
    stale.store.withdraw(headers(), news, "1765540799000"),
    refusedWith(409, "NEWS_CHANGED"),
  );
  // The same version, yet no row: it is in a state the action does not take.
  await assert.rejects(
    stale.store.save(headers(), { ...input(), id: news, expectedVersion: "1765540800000" }),
    refusedWith(409, "NEWS_STATE"),
  );
  await assert.rejects(stale.store.publish(headers(), news), refusedWith(409, "NEWS_STATE"));
  await assert.rejects(stale.store.withdraw(headers(), news), refusedWith(409, "NEWS_STATE"));
  const gone = fixture({ role: "owner", updated: 0, version: null });
  await assert.rejects(gone.store.publish(headers(), news), refusedWith(404, "NEWS_NOT_FOUND"));
  // Only a draft or a published one is changed, only a draft is published or deleted, only a
  // published one is withdrawn.
  const sql = (pattern: RegExp) =>
    stale.statements
      .map(({ text }) => text.replace(/\s+/g, " "))
      .find((text) => pattern.test(text));
  assert.match(
    sql(/SET title = \$2/) ?? "",
    /WHERE n\.id = \$1 AND n\.status IN \('draft', 'published'\)/,
  );
  assert.match(
    sql(/SET status = 'published'/) ?? "",
    /published_at = now\(\).*WHERE n\.id = \$1 AND n\.status = 'draft'.*n\.shows_until >= \(now\(\) AT TIME ZONE 'Europe\/Sarajevo'\)::date/,
  );
  assert.match(
    sql(/SET status = 'withdrawn'/) ?? "",
    /withdrawn_at = now\(\).*WHERE n\.id = \$1 AND n\.status = 'published'/,
  );
  // A draft whose last day has passed is not published.
  const late = fixture({ role: "owner", updated: 0, expired: true });
  await assert.rejects(late.store.publish(headers(), news), refusedWith(409, "NEWS_EXPIRED"));
  // What was published is not deleted; a draft that is already gone is no error.
  const kept = fixture({ role: "owner", deleted: 0 });
  await assert.rejects(kept.store.remove(headers(), news), refusedWith(409, "NEWS_STATE"));
  assert.match(
    kept.writes()[0] ?? "",
    /^DELETE FROM app_news n WHERE n\.id = \$1 AND n\.status = 'draft'$/,
  );
  const absent = fixture({ role: "owner", deleted: 0, version: null });
  await absent.store.remove(headers(), news);
});

test("a signed-in person reads her one announcement, and closing it is recorded for her account", async () => {
  const row = {
    id: news,
    title: "Primjer: nova karta",
    body: "Primjer: karta pokazuje više.",
    buttonLabel: "Otvori kartu",
    buttonTarget: "/mapa",
  };
  const member = fixture({ role: "member", current: row });
  const shown = await member.store.current(new Headers(), "de");
  assert.deepEqual(shown, {
    accountId: "user-1",
    news: {
      id: news,
      title: row.title,
      body: row.body,
      button: { label: "Otvori kartu", target: "/mapa" },
    },
  });
  const asked = member.statements.find(({ text }) => text === currentAppNewsSql);
  assert.deepEqual(asked?.values, ["user-1", "de"]);
  // Reading writes nothing: it is not seen until she closes it.
  assert.deepEqual(member.writes(), []);
  assert.equal(
    await fixture({ role: "member", current: null }).store.current(new Headers(), "bs"),
    null,
  );
  // A button whose business is no longer public, or whose page is not one of the app's, is left out.
  const hidden = fixture({
    role: "member",
    current: { ...row, buttonTarget: `/djelatnosti/${business}` },
    targetExists: false,
  });
  assert.equal((await hidden.store.current(new Headers(), "bs"))?.news.button, null);
  const foreign = fixture({
    role: "member",
    current: { ...row, buttonTarget: "/administracija" },
  });
  assert.equal((await foreign.store.current(new Headers(), "bs"))?.news.button, null);

  // Closing: the call names the account the page was drawn for.
  await assert.rejects(
    member.store.seen(new Headers(), news),
    refusedWith(401, "ACCOUNT_IDENTITY_CHANGED"),
  );
  await assert.rejects(
    member.store.seen(new Headers({ "X-AhiBizz-Account-ID": "user-2" }), news),
    refusedWith(401, "ACCOUNT_IDENTITY_CHANGED"),
  );
  await assert.rejects(member.store.seen(headers(), "x"), refusedWith(400, "INVALID_REQUEST"));
  assert.deepEqual(member.writes(), []);
  await member.store.seen(headers(), news);
  const mark = member.statements.find(({ text }) => text === markAppNewsSeenSql);
  assert.deepEqual(mark?.values, ["user-1", news]);
  // A draft, or an id that names nothing, is not found and nothing is marked.
  const unknown = fixture({ role: "member", version: null });
  await assert.rejects(unknown.store.seen(headers(), news), refusedWith(404, "NEWS_NOT_FOUND"));
  assert.deepEqual(unknown.writes(), []);
});

test("closing is sent from the app's own origin, as JSON that names only the announcement", async () => {
  const calls: unknown[] = [];
  let failure: unknown = null;
  const handler = createAppNewsHttpHandler({
    baseURL: origin,
    store: {
      async seen(_headers: Headers, id: unknown) {
        if (failure) throw failure;
        calls.push(id);
      },
    },
  });
  const request = (
    change: {
      method?: string;
      path?: string;
      origin?: string | null;
      type?: string;
      body?: string;
    } = {},
  ) => {
    const requestHeaders = new Headers({ "Content-Type": change.type ?? "application/json" });
    if (change.origin !== null) requestHeaders.set("Origin", change.origin ?? origin);
    const method = change.method ?? "POST";
    return handler(
      new Request(`${origin}${change.path ?? "/api/app-news/seen"}`, {
        method,
        headers: requestHeaders,
        body: method === "POST" ? (change.body ?? JSON.stringify({ id: news })) : undefined,
      }),
    );
  };
  const ok = await request();
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { seen: true });
  assert.equal(ok.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(calls, [news]);
  for (const [change, status, code] of [
    [{ origin: "https://evil.example" }, 403, "INVALID_ORIGIN"],
    [{ origin: null }, 403, "INVALID_ORIGIN"],
    [{ method: "GET" }, 405, "METHOD_NOT_ALLOWED"],
    [{ type: "text/plain" }, 415, "INVALID_CONTENT_TYPE"],
    [{ body: "{" }, 400, "INVALID_REQUEST"],
    [{ body: JSON.stringify([news]) }, 400, "INVALID_REQUEST"],
    [{ body: JSON.stringify({ id: news, account: "user-2" }) }, 400, "INVALID_REQUEST"],
    [{ path: "/api/app-news/seen?x=1" }, 404, "NOT_FOUND"],
    [{ path: "/api/app-news" }, 404, "NOT_FOUND"],
  ] as const) {
    const refused = await request(change);
    assert.equal(refused.status, status, JSON.stringify(change));
    assert.equal((await refused.json()).code, code, JSON.stringify(change));
  }
  assert.deepEqual(calls, [news]);
  failure = new Error("database away");
  const down = await request();
  assert.equal(down.status, 503);
  assert.deepEqual(await down.json(), { code: "APP_NEWS_UNAVAILABLE" });
});
