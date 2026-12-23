import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Pool } from "pg";
import sharp from "sharp";
import { adminReturnPath, homeBannerPath } from "../src/lib/admin-navigation";
import {
  homeBannerFields,
  homeBannerImageMaxBytes,
  homeBannerNotice,
  homeBannerState,
  readBannerBusiness,
  readBannerUrl,
  readHomeBannerInput,
  readSarajevoTime,
  sarajevoField,
} from "../src/lib/home-banner";
import { catalog } from "../src/lib/i18n/catalog";
import type { AuthService } from "../src/server/auth/service";
import {
  createHomeBannerStore,
  homeBannerView,
  liveHomeBannerSql,
} from "../src/server/home-banner";

const business = "2db05320-d43a-442b-bde9-c8731f79cd7e";
const good = {
  business: `https://ahibizz.com/djelatnosti/${business}`,
  url: "",
  title: "Selidba stana bez stresa",
  subtitle: "",
  ctaLabel: "",
  startsAt: "2026-12-01T09:30",
  endsAt: "",
  position: "0",
  active: "on",
};

test("a whole form is read: one target, cleaned text, the default button and Sarajevo's clock", () => {
  const read = readHomeBannerInput(good);
  assert.ok(read.ok);
  assert.deepEqual(read.value, {
    businessId: business,
    url: null,
    title: "Selidba stana bez stresa",
    subtitle: null,
    ctaLabel: "Pošalji upit",
    // 09:30 in Sarajevo in December is 08:30 UTC.
    startsAt: new Date("2026-12-01T08:30:00Z"),
    endsAt: null,
    active: true,
    position: 0,
  });
  const linked = readHomeBannerInput({ ...good, business: "", url: "/mapa", active: undefined });
  assert.ok(linked.ok);
  assert.equal(linked.value.url, "/mapa");
  assert.equal(linked.value.businessId, null);
  assert.equal(linked.value.active, false);
});

test("a banner leads to exactly one place, and never to another host by a trick", () => {
  const target = (change: Record<string, unknown>) => {
    const read = readHomeBannerInput({ ...good, ...change });
    return read.ok ? [] : read.fields;
  };
  assert.deepEqual(target({ business: "", url: "" }), ["target"]);
  assert.deepEqual(target({ url: "/mapa" }), ["target"]);
  assert.deepEqual(target({ business: "pekara" }), ["target"]);
  for (const url of [
    "//evil.example",
    "/\\evil.example",
    "http://primjer.ba",
    "javascript:alert(1)",
    "https://user:pass@primjer.ba",
    "https://primjer.ba/a b",
    "mapa",
    `/${"a".repeat(500)}`,
  ]) {
    assert.equal(readBannerUrl(url), null, url);
    assert.deepEqual(target({ business: "", url }), ["target"], url);
  }
  assert.equal(readBannerUrl("https://primjer.ba/ponuda?x=1"), "https://primjer.ba/ponuda?x=1");
  assert.equal(readBannerBusiness(business.toUpperCase()), business);
  assert.equal(readBannerBusiness(`/djelatnosti/${business}?mjesto=sarajevo`), business);
  assert.equal(readBannerBusiness(`/djelatnosti/${business}x`), null);
});

test("every field keeps the table's bounds, counted in characters", () => {
  const fields = (change: Record<string, unknown>) => {
    const read = readHomeBannerInput({ ...good, ...change });
    return read.ok ? [] : read.fields;
  };
  const emoji = String.fromCodePoint(0x1f69a);
  assert.deepEqual(fields({ title: "A" }), ["title"]);
  assert.deepEqual(fields({ title: emoji.repeat(61) }), ["title"]);
  assert.deepEqual(fields({ title: emoji.repeat(60) }), []);
  assert.deepEqual(fields({ title: "Selidba\nstana" }), ["title"]);
  assert.deepEqual(fields({ title: `Selidba${String.fromCodePoint(0x202e)}` }), ["title"]);
  assert.deepEqual(fields({ subtitle: "s".repeat(121) }), ["subtitle"]);
  assert.deepEqual(fields({ ctaLabel: "x" }), ["ctaLabel"]);
  assert.deepEqual(fields({ ctaLabel: "c".repeat(25) }), ["ctaLabel"]);
  assert.deepEqual(fields({ startsAt: "" }), ["startsAt"]);
  assert.deepEqual(fields({ startsAt: "2026-02-30T10:00" }), ["startsAt"]);
  assert.deepEqual(fields({ endsAt: "2026-12-01T09:30" }), ["endsAt"]);
  assert.deepEqual(fields({ endsAt: "sutra" }), ["endsAt"]);
  for (const position of ["-1", "100", "1.5", "x"])
    assert.deepEqual(fields({ position }), ["position"], position);
  assert.deepEqual(fields({ title: "", position: "x", business: "" }), [
    "target",
    "title",
    "position",
  ]);
  assert.deepEqual(homeBannerFields("title,target,price"), ["title", "target"]);
  assert.equal(homeBannerNotice("sacuvano"), "sacuvano");
  assert.equal(homeBannerNotice("toString"), null);
});

test("Sarajevo's clock is read in summer and winter alike, and shown back the same", () => {
  assert.equal(readSarajevoTime("2027-07-01T12:00")?.toISOString(), "2027-07-01T10:00:00.000Z");
  assert.equal(readSarajevoTime("2026-12-24T00:15")?.toISOString(), "2026-12-23T23:15:00.000Z");
  assert.equal(sarajevoField("2027-07-01T10:00:00.000Z"), "2027-07-01T12:00");
  assert.equal(sarajevoField("2026-12-23T23:15:00.000Z"), "2026-12-24T00:15");
});

test("a banner stands only while it is on and in its time", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const at = (startsAt: string, endsAt: string | null, active = true) =>
    homeBannerState({ startsAt, endsAt, active }, now);
  assert.equal(at("2026-12-01T00:00:00Z", null), "live");
  assert.equal(at("2026-12-01T00:00:00Z", "2026-12-31T00:00:00Z"), "live");
  assert.equal(at("2026-12-11T00:00:00Z", null), "scheduled");
  assert.equal(at("2026-12-01T00:00:00Z", "2026-12-10T12:00:00Z"), "ended");
  assert.equal(at("2026-12-01T00:00:00Z", null, false), "off");
});

test("the home reads one live banner, of a public business, and nothing of money", () => {
  const sql = liveHomeBannerSql.replace(/\s+/g, " ");
  assert.match(
    sql,
    /WHERE h\.active AND h\.starts_at <= now\(\) AND \(h\.ends_at IS NULL OR h\.ends_at > now\(\)\)/,
  );
  assert.match(
    sql,
    /h\.business_id IS NULL OR \(b\.deleted_at IS NULL AND b\.status = 'published'/,
  );
  assert.match(sql, /ORDER BY h\.position, h\.starts_at, h\.id LIMIT 1$/);
  const migration = readFileSync("db/migrations/0074_home_rows.sql", "utf8");
  const table = /CREATE TABLE home_banner \(([\s\S]*?)\n\);/.exec(migration)?.[1] ?? "";
  assert.ok(table);
  // The table and the home's query hold no price, payment, package or promotion; the code
  // calls nothing of payments.
  for (const source of [table, liveHomeBannerSql])
    assert.doesNotMatch(source, /price|amount|payment|paypal|promotion|package|_bam|_eur/i);
  for (const file of [
    "src/server/home-banner.ts",
    "src/app/(public)/administracija/baner/page.tsx",
    "src/components/home/HomeSponsoredBanner.tsx",
  ])
    assert.doesNotMatch(readFileSync(file, "utf8"), /from "[^"]*(paypal|promotions|billing)/, file);
  // The view leads to the business profile, or to the address as given.
  const row = {
    id: "b4c1f0e4-6b0e-4c55-9d43-3c3b0a1d2e3f",
    title: "Selidba stana bez stresa",
    subtitle: null,
    ctaLabel: "Pošalji upit",
    url: null,
    businessId: business,
    businessName: "Selidbe Brzi Kombi",
    businessCity: "Sarajevo",
    width: 1600,
    height: 900,
    version: "1764576000000",
  };
  const view = homeBannerView(row);
  assert.equal(view.href, `/djelatnosti/${business}`);
  assert.equal(view.external, false);
  assert.equal(view.image?.src, `/api/home-banner/${row.id}/image?v=1764576000000`);
  const outside = homeBannerView({
    ...row,
    businessId: null,
    url: "https://primjer.ba",
    width: null,
  });
  assert.equal(outside.external, true);
  assert.equal(outside.businessName, null);
  assert.equal(outside.image, null);
});

test("the administration's page has its closed return path and every text is translated", () => {
  assert.equal(adminReturnPath(homeBannerPath), homeBannerPath);
  assert.equal(adminReturnPath(`${homeBannerPath}/x`), null);
  for (const text of ["Sponzorisano", "Pošalji upit", "Reklamni baner", "Uživo", "Naslov"])
    assert.ok(catalog[text], text);
});

type Script = { role: "owner" | "member"; businessExists?: boolean; updated?: number };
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
      if (/FROM directory_business WHERE id/.test(text))
        return script.businessExists === false
          ? { rowCount: 0, rows: [] }
          : { rowCount: 1, rows: [{}] };
      if (/^UPDATE home_banner/.test(text.trim()))
        return { rowCount: script.updated ?? 1, rows: [] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const writes = () =>
    statements
      .filter(({ text }) => /^\s*(INSERT|UPDATE|DELETE)\b/.test(text))
      .map(({ text }) => text);
  return { store: createHomeBannerStore(auth, pool), statements, writes };
}
const input = () => {
  const read = readHomeBannerInput(good);
  assert.ok(read.ok);
  return read.value;
};
const headers = () => new Headers({ "X-AhiBizz-Account-ID": "user-1" });
const refusedWith = (status: number, code: string) => (error: unknown) =>
  (error as { status?: number }).status === status && (error as { code?: string }).code === code;

test("a member is refused before anything is written; the administration saves", async () => {
  const member = fixture({ role: "member" });
  await assert.rejects(member.store.save(headers(), input()), refusedWith(403, "OWNER_REQUIRED"));
  // Refused for the role and not for the picture, which is therefore never decoded.
  await assert.rejects(
    member.store.save(headers(), { ...input(), image: new Uint8Array([1, 2, 3]) }),
    refusedWith(403, "OWNER_REQUIRED"),
  );
  await assert.rejects(
    member.store.switchOff(headers(), business),
    refusedWith(403, "OWNER_REQUIRED"),
  );
  await assert.rejects(
    member.store.remove(headers(), business),
    refusedWith(403, "OWNER_REQUIRED"),
  );
  await assert.rejects(member.store.list(headers()), refusedWith(403, "OWNER_REQUIRED"));
  assert.deepEqual(member.writes(), []);

  const owner = fixture({ role: "owner" });
  const { id } = await owner.store.save(headers(), input());
  assert.match(id, /^[0-9a-f-]{36}$/);
  const insert = owner.statements.find(({ text }) => /INSERT INTO home_banner \(/.test(text));
  assert.ok(insert);
  assert.deepEqual(insert.values.slice(1), [
    business,
    null,
    "Selidba stana bez stresa",
    null,
    "Pošalji upit",
    new Date("2026-12-01T08:30:00Z"),
    null,
    true,
    0,
    "user-1",
  ]);
  // Nothing of a paid promotion is touched.
  assert.ok(owner.statements.every(({ text }) => !/promotion|paypal|account_package/i.test(text)));
});

test("a missing business, a missing banner and a bad picture are refused", async () => {
  const gone = fixture({ role: "owner", businessExists: false });
  await assert.rejects(gone.store.save(headers(), input()), refusedWith(404, "BUSINESS_NOT_FOUND"));
  assert.deepEqual(gone.writes(), []);
  const missing = fixture({ role: "owner", updated: 0 });
  await assert.rejects(
    missing.store.save(headers(), { ...input(), id: business }),
    refusedWith(404, "BANNER_NOT_FOUND"),
  );
  await assert.rejects(
    missing.store.switchOff(headers(), business),
    refusedWith(404, "BANNER_NOT_FOUND"),
  );
  const owner = fixture({ role: "owner" });
  await assert.rejects(
    owner.store.switchOff(headers(), "1; DROP"),
    refusedWith(400, "INVALID_REQUEST"),
  );
  await assert.rejects(
    owner.store.save(headers(), { ...input(), image: new Uint8Array(homeBannerImageMaxBytes + 1) }),
    refusedWith(413, "MEDIA_TOO_LARGE"),
  );
  await assert.rejects(
    owner.store.save(headers(), { ...input(), image: new Uint8Array([1, 2, 3]) }),
    refusedWith(400, "MEDIA_INVALID"),
  );
  await assert.rejects(
    owner.store.save(headers(), { ...input(), url: "/mapa" }),
    refusedWith(400, "INVALID_REQUEST"),
  );
  assert.deepEqual(owner.writes(), []);
});

test("a banner changed since its form was opened is not overwritten", async () => {
  const stale = fixture({ role: "owner", updated: 0 });
  await assert.rejects(
    stale.store.save(headers(), { ...input(), id: business, expectedVersion: "1764577800000" }),
    refusedWith(409, "BANNER_CHANGED"),
  );
  const update = stale.statements.find(({ text }) => /^\s*UPDATE home_banner/.test(text));
  assert.ok(update);
  assert.match(update.text, /\$12::text IS NULL OR/);
  assert.equal(update.values.at(-1), "1764577800000");
});

test("a picture is stored as WebP within the table's bounds", async () => {
  const png = await sharp({
    create: { width: 2400, height: 1200, channels: 3, background: { r: 20, g: 30, b: 40 } },
  })
    .png()
    .toBuffer();
  const owner = fixture({ role: "owner" });
  await owner.store.save(headers(), { ...input(), image: new Uint8Array(png) });
  const stored = owner.statements.find(({ text }) => /INSERT INTO home_banner_image/.test(text));
  assert.ok(stored);
  const [, bytes, width, height] = stored.values as [string, Buffer, number, number];
  assert.equal(width, 1600);
  assert.equal(height, 800);
  assert.equal((await sharp(bytes).metadata()).format, "webp");
});
