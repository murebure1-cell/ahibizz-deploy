import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Pool } from "pg";
import { adminReturnPath, homeFeaturedPath } from "../src/lib/admin-navigation";
import {
  featuredAfter,
  homeFeaturedLimit,
  homeFeaturedNotice,
  homeFeaturedNotices,
  readFeaturedBusiness,
  readFeaturedMove,
  readFeaturedQuery,
} from "../src/lib/home-featured";
import { catalog } from "../src/lib/i18n/catalog";
import type { AuthService } from "../src/server/auth/service";
import {
  createHomeFeaturedStore,
  publicHomeFeaturedSql,
  readPublicHomeFeatured,
  viewerHomeFeaturedSql,
} from "../src/server/home-featured";

const a = "2db05320-d43a-442b-bde9-c8731f79cd7e";
const b = "307a521e-4480-42f9-ae1d-13863e472b1f";
const c = "b4c1f0e4-6b0e-4c55-9d43-3c3b0a1d2e3f";
const d = "d0914355-b85e-40cd-b570-95eea243dc26";

test("the business to add is an id or a profile link, nothing else", () => {
  assert.equal(readFeaturedBusiness(a), a);
  assert.equal(readFeaturedBusiness(`  ${a.toUpperCase()} `), a);
  assert.equal(readFeaturedBusiness(`https://ahibizz.com/djelatnosti/${a}`), a);
  assert.equal(readFeaturedBusiness(`/djelatnosti/${a}?x=1`), a);
  for (const value of ["", "x", `${a}x`, "1; DROP TABLE home_featured", null, 7, undefined])
    assert.equal(readFeaturedBusiness(value), null, String(value));
});

test("a move is up or down, and a search is one short line", () => {
  assert.equal(readFeaturedMove("up"), "up");
  assert.equal(readFeaturedMove("down"), "down");
  assert.equal(readFeaturedMove("left"), null);
  assert.equal(readFeaturedMove(undefined), null);
  assert.equal(readFeaturedQuery("  Pekara   Mostar "), "Pekara Mostar");
  assert.equal(readFeaturedQuery("x"), null);
  assert.equal(readFeaturedQuery("p".repeat(81)), null);
  assert.equal(readFeaturedQuery("pe‮kara"), null);
  assert.equal(readFeaturedQuery(["pekara"]), null);
});

test("the list holds at most three businesses, none twice, and moves stay inside it", () => {
  assert.equal(homeFeaturedLimit, 3);
  assert.deepEqual(featuredAfter([], { add: a }), [a]);
  assert.deepEqual(featuredAfter([a, b], { add: c }), [a, b, c]);
  assert.equal(featuredAfter([a, b, c], { add: d }), null);
  assert.equal(featuredAfter([a], { add: a }), null);
  assert.deepEqual(featuredAfter([a, b, c], { remove: b }), [a, c]);
  assert.deepEqual(featuredAfter([a, b, c], { remove: d }), [a, b, c]);
  assert.deepEqual(featuredAfter([a, b, c], { move: c, direction: "up" }), [a, c, b]);
  assert.deepEqual(featuredAfter([a, b, c], { move: a, direction: "down" }), [b, a, c]);
  assert.deepEqual(featuredAfter([a, b, c], { move: a, direction: "up" }), [a, b, c]);
  assert.deepEqual(featuredAfter([a, b, c], { move: c, direction: "down" }), [a, b, c]);
  assert.equal(featuredAfter([a], { move: d, direction: "up" }), null);
  assert.deepEqual(featuredAfter([a], { set: [c, a] }), [c, a]);
  assert.equal(featuredAfter([], { set: [a, a] }), null);
  assert.equal(featuredAfter([], { set: [a, b, c, d] }), null);
});

test("notices are read only by their own words", () => {
  assert.equal(homeFeaturedNotice("dodano"), "dodano");
  assert.equal(homeFeaturedNotice("toString"), null);
  assert.equal(homeFeaturedNotice(undefined), null);
  for (const { text } of Object.values(homeFeaturedNotices)) assert.ok(catalog[text], text);
});

test("the table holds a place, who chose and when, and nothing of money or marks", () => {
  const migration = readFileSync("db/migrations/0075_home_featured.sql", "utf8");
  const table = /CREATE TABLE home_featured \(([\s\S]*?)\n\);/.exec(migration)?.[1] ?? "";
  assert.ok(table);
  assert.match(
    table,
    /business_id uuid PRIMARY KEY REFERENCES directory_business\(id\) ON DELETE CASCADE/,
  );
  assert.match(table, /position smallint NOT NULL UNIQUE CHECK \(position BETWEEN 0 AND 2\)/);
  assert.match(table, /chosen_by text REFERENCES auth_user\(id\) ON DELETE SET NULL/);
  assert.match(table, /chosen_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.doesNotMatch(
    table,
    /price|amount|payment|package|promotion|order|wallet|verified|badge|halal/i,
  );
  for (const file of [
    "src/server/home-featured.ts",
    "src/lib/home-featured.ts",
    "src/app/(public)/administracija/istaknute/page.tsx",
    "src/components/admin/HomeFeaturedAdmin.tsx",
  ])
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /from "[^"]*(paypal|promotions|billing|verification)/,
      file,
    );
});

test("the home reads the chosen businesses that are public, in order, past a viewer's block", async () => {
  for (const sql of [publicHomeFeaturedSql, viewerHomeFeaturedSql]) {
    const flat = sql.replace(/\s+/g, " ");
    assert.match(flat, /FROM home_featured f JOIN directory_business b ON b\.id = f\.business_id/);
    assert.match(flat, /b\.deleted_at IS NULL AND b\.status = 'published'/);
    assert.match(flat, /u\.approval = 'approved'/);
    assert.match(flat, /ORDER BY f\.position, f\.business_id LIMIT 3$/);
  }
  assert.doesNotMatch(publicHomeFeaturedSql, /people_block/);
  assert.match(
    viewerHomeFeaturedSql.replace(/\s+/g, " "),
    /NOT EXISTS \(SELECT 1 FROM people_block pb WHERE pb\.actor_id = \$1 AND pb\.target_id = b\.owner_user_id AND pb\.blocked\)/,
  );
  const calls: unknown[][] = [];
  const database = {
    async query(text: string, values?: unknown[]) {
      calls.push([text, values]);
      return { rows: [] };
    },
  };
  assert.deepEqual(await readPublicHomeFeatured(database), []);
  assert.deepEqual(await readPublicHomeFeatured(database, "viewer-1"), []);
  assert.equal(calls[0]?.[0], publicHomeFeaturedSql);
  assert.equal(calls[0]?.[1], undefined);
  assert.equal(calls[1]?.[0], viewerHomeFeaturedSql);
  assert.deepEqual(calls[1]?.[1], ["viewer-1"]);
});

type Script = {
  role: "owner" | "member";
  current?: string[];
  publicIds?: string[];
};
function fixture(script: Script) {
  const statements: { text: string; values: unknown[] }[] = [];
  const auth = {
    api: {
      getSession: async () => ({
        session: { id: "session-1", userId: "user-1", token: "token-1" },
        user: { id: "user-1" },
      }),
    },
  } as unknown as AuthService;
  const client = {
    async query(text: string, values: unknown[] = []) {
      statements.push({ text, values });
      if (/FROM auth_user WHERE id = \$1/.test(text))
        return {
          rowCount: 1,
          rows: [
            {
              id: "user-1",
              name: "Admin",
              email: "admin@fixture.invalid",
              emailVerified: true,
              role: script.role,
              approval: "approved",
            },
          ],
        };
      if (/auth_session/.test(text)) return { rowCount: 1, rows: [{ id: "session-1" }] };
      if (/FROM home_featured ORDER BY position/.test(text)) {
        const rows = (script.current ?? []).map((businessId) => ({
          businessId,
          chosenBy: "earlier",
          chosenAt: new Date("2026-12-01T08:00:00Z"),
        }));
        return { rowCount: rows.length, rows };
      }
      if (/WHERE b\.id = ANY\(\$1::uuid\[\]\)/.test(text)) {
        const wanted = values[0] as string[];
        const rows = wanted
          .filter((id) => (script.publicIds ?? [a, b, c, d]).includes(id))
          .map((id) => ({ id }));
        return { rowCount: rows.length, rows };
      }
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const writes = () => statements.filter(({ text }) => /^\s*(INSERT|UPDATE|DELETE)\b/.test(text));
  return { store: createHomeFeaturedStore(auth, pool), statements, writes };
}
const headers = () => new Headers({ "X-AhiBizz-Account-ID": "user-1" });
const refusedWith = (status: number, code: string) => (error: unknown) =>
  (error as { status?: number }).status === status && (error as { code?: string }).code === code;

test("a member is refused before anything is read or written", async () => {
  const member = fixture({ role: "member" });
  await assert.rejects(member.store.list(headers()), refusedWith(403, "OWNER_REQUIRED"));
  await assert.rejects(member.store.add(headers(), a), refusedWith(403, "OWNER_REQUIRED"));
  await assert.rejects(member.store.remove(headers(), a), refusedWith(403, "OWNER_REQUIRED"));
  await assert.rejects(member.store.move(headers(), a, "up"), refusedWith(403, "OWNER_REQUIRED"));
  await assert.rejects(
    member.store.search(headers(), "pekara"),
    refusedWith(403, "OWNER_REQUIRED"),
  );
  assert.deepEqual(member.writes(), []);
  assert.ok(member.statements.every(({ text }) => !/home_featured/.test(text)));
});

test("the administration adds, moves and removes; kept rows keep who chose them", async () => {
  const owner = fixture({ role: "owner", current: [a, b] });
  assert.deepEqual(await owner.store.add(headers(), c), { businessIds: [a, b, c] });
  assert.ok(owner.statements.some(({ text }) => /LOCK TABLE home_featured/.test(text)));
  const inserts = owner
    .writes()
    .filter(({ text }) => /INSERT INTO home_featured/.test(text))
    .map(({ values }) => values.slice(0, 3));
  assert.deepEqual(inserts, [
    [a, 0, "earlier"],
    [b, 1, "earlier"],
    [c, 2, "user-1"],
  ]);
  const moved = fixture({ role: "owner", current: [a, b, c] });
  assert.deepEqual(await moved.store.move(headers(), c, "up"), { businessIds: [a, c, b] });
  const removed = fixture({ role: "owner", current: [a, b, c] });
  assert.deepEqual(await removed.store.remove(headers(), a), { businessIds: [b, c] });
  // Nothing of a paid promotion, package or payment is touched.
  for (const { statements } of [owner, moved, removed])
    assert.ok(statements.every(({ text }) => !/promotion|paypal|account_package/i.test(text)));
});

test("a fourth, a repeat, a hidden business and a bad id are refused without a write", async () => {
  const full = fixture({ role: "owner", current: [a, b, c] });
  await assert.rejects(full.store.add(headers(), d), refusedWith(409, "FEATURED_FULL"));
  const twice = fixture({ role: "owner", current: [a] });
  await assert.rejects(twice.store.add(headers(), a), refusedWith(409, "FEATURED_DUPLICATE"));
  const hidden = fixture({ role: "owner", current: [], publicIds: [] });
  await assert.rejects(hidden.store.add(headers(), a), refusedWith(404, "BUSINESS_NOT_FOUND"));
  const missing = fixture({ role: "owner", current: [a] });
  await assert.rejects(
    missing.store.move(headers(), b, "down"),
    refusedWith(404, "FEATURED_NOT_FOUND"),
  );
  const gone = fixture({ role: "owner", current: [a] });
  await assert.rejects(gone.store.remove(headers(), b), refusedWith(404, "FEATURED_NOT_FOUND"));
  const bad = fixture({ role: "owner", current: [a] });
  await assert.rejects(bad.store.add(headers(), "1; DROP"), refusedWith(400, "INVALID_REQUEST"));
  await assert.rejects(bad.store.search(headers(), "x"), refusedWith(400, "INVALID_REQUEST"));
  for (const { writes } of [full, twice, hidden, missing, gone, bad])
    assert.deepEqual(writes(), []);
});

test("the page, the menu and the home are wired to the administration's list", () => {
  assert.equal(homeFeaturedPath, "/administracija/istaknute");
  assert.equal(adminReturnPath(homeFeaturedPath), homeFeaturedPath);
  assert.equal(adminReturnPath(`${homeFeaturedPath}/x`), null);
  const page = readFileSync("src/app/(public)/administracija/istaknute/page.tsx", "utf8");
  assert.match(page, /export const generateMetadata = titled\("Istaknute na početnoj"\)/);
  assert.match(page, /export const dynamic = "force-dynamic"/);
  const body = page.slice(page.indexOf("export default async function"));
  assert.match(body, /^[^{]*\{[\s\S]*?\)[^{]*\{\s*await requireOpen\(\);/);
  // Every action is bound to the operator who opened the page, and refreshes the home.
  for (const action of ["add", "move", "remove"]) {
    const source = page.slice(page.indexOf(`async function ${action}(`));
    const end = source.indexOf("\n}\n");
    const fn = source.slice(0, end);
    assert.match(fn, /"use server"/, action);
    assert.match(fn, /boundToOperator\(await headers\(\), form\.get\("operator"\)\)/, action);
    assert.match(fn, /refreshHome\(\)/, action);
  }
  assert.match(page, /revalidatePath\("\/pocetna"\)/);
  assert.match(page, /revalidatePath\("\/"\)/);
  const system = readFileSync("src/components/admin/AdminSystem.tsx", "utf8");
  assert.match(system, /title="Istaknute na početnoj"[\s\S]*?href=\{homeFeaturedPath\}/);
  assert.ok(system.indexOf("Reklamni baner") < system.indexOf("Istaknute na početnoj"));
  const home = readFileSync("src/components/home/DirectoryHome.tsx", "utf8");
  assert.doesNotMatch(home, /homeAllPromotions|istaknute=sve/);
  assert.match(home, /readHomeFeatured\(viewer\)/);
  assert.match(home, /sub=\{t\("Izdvojila administracija AhiBizza"\)\}/);
  assert.match(home, /laterIds: chosen\?\.map\(\(\{ id \}\) => id\)/);
  for (const text of ["Istaknute na početnoj", "Izdvojila administracija AhiBizza"])
    assert.ok(catalog[text], text);
});
