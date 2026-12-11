import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Pool, PoolClient } from "pg";
import { adminReturnPath } from "../src/lib/admin-navigation";
import { adminGroupOf, adminMenuGroups } from "../src/lib/admin-tabs";
import {
  accountWarningsPath,
  issuedWarningsPath,
  moderationPageSize,
  moderationPaths,
} from "../src/lib/moderation";
import { signedInReturnPath } from "../src/lib/session-navigation";
import { AccountAccessError } from "../src/server/auth/accounts";
import type { AuthService } from "../src/server/auth/service";
import {
  containsPattern,
  createModerationService,
  issuedWarningsQuery,
} from "../src/server/moderation/service";
import { ModerationError } from "../src/server/moderation/validation";

/** Izdate opomene (owner, 2026-12-11): a read over business_warning for the administration only. */

const signedIn = {
  api: {
    getSession: async () => ({
      session: { id: "session-1", userId: "admin-1", token: "token-1" },
      user: { id: "admin-1" },
    }),
  },
} as unknown as AuthService;
const signedOut = { api: { getSession: async () => null } } as unknown as AuthService;

function warningRow(index: number) {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    sequence: 1,
    rule: "inaccurate_data",
    finding: "Radno vrijeme na profilu nije tačno.",
    source: "administration",
    issuedAt: new Date(Date.UTC(2026, 11, 1, 10, 0, index)),
    businessId: "2f1c7a52-4d0a-4c3b-9a51-6f1d2b3c4d5e",
    businessTitle: "Primjer djelatnost",
    city: "Tuzla",
    suspended: false,
    count: 1,
    ownerId: "owner-1",
    ownerName: "Primjer vlasnik",
  };
}

/** A pool whose one client answers the account checks and the list, and records every query. */
function fakePool(role: "owner" | "member", rows = [warningRow(1)]) {
  const queries: { text: string; values?: unknown[] }[] = [];
  let connected = 0;
  const client = {
    async query(text: string, values?: unknown[]) {
      queries.push({ text, values });
      if (/FROM auth_user WHERE id = \$1/.test(text))
        return {
          rows: [
            {
              id: "admin-1",
              name: "AhiBizz administracija",
              email: "admin@example.invalid",
              emailVerified: true,
              role,
              approval: "approved",
            },
          ],
          rowCount: 1,
        };
      if (/locked_session/.test(text)) return { rows: [{ id: "session-1" }], rowCount: 1 };
      if (/FROM business_warning w/.test(text)) return { rows, rowCount: rows.length };
      return { rows: [], rowCount: 0 };
    },
    release() {},
  } as unknown as PoolClient;
  const pool = {
    async connect() {
      connected += 1;
      return client;
    },
  } as unknown as Pool;
  return { pool, queries, connections: () => connected };
}
const listQueries = (queries: { text: string; values?: unknown[] }[]) =>
  queries.filter((query) => /FROM business_warning w/.test(query.text));

test("the search is trimmed, bounded and taken literally", () => {
  assert.equal(issuedWarningsQuery(undefined), null);
  assert.equal(issuedWarningsQuery(null), null);
  assert.equal(issuedWarningsQuery("   "), null);
  assert.equal(issuedWarningsQuery("  Pekara \n  Lipa "), "Pekara Lipa");
  assert.throws(
    () => issuedWarningsQuery(5),
    (error: unknown) => {
      return error instanceof ModerationError && error.status === 400;
    },
  );
  assert.throws(() => issuedWarningsQuery("a".repeat(81)), ModerationError);
  assert.equal(issuedWarningsQuery("a".repeat(80)), "a".repeat(80));
  assert.equal(containsPattern("Lipa"), "%Lipa%");
  assert.equal(containsPattern("100%_\\"), "%100\\%\\_\\\\%");
});

test("the administration reads the warnings newest first, a page at a time", async () => {
  const rows = Array.from({ length: moderationPageSize + 1 }, (_, index) => warningRow(index));
  const { pool, queries } = fakePool("owner", rows);
  const result = await createModerationService(signedIn, pool).issued(
    new Headers({ "X-AhiBizz-Account-ID": "admin-1" }),
    2,
    " Lipa ",
  );
  const [list] = listQueries(queries);
  assert.ok(list);
  assert.match(list.text, /ORDER BY w\.issued_at DESC, w\.id DESC/);
  // Only a read: no write touches the warnings or anything else.
  assert.ok(!queries.some((query) => /\b(INSERT|UPDATE|DELETE)\b/.test(query.text)));
  assert.deepEqual(list.values, [moderationPageSize + 1, 2 * moderationPageSize, "%Lipa%"]);
  assert.equal(result.page, 2);
  assert.equal(result.query, "Lipa");
  assert.equal(result.hasMore, true);
  assert.equal(result.items.length, moderationPageSize);
  assert.equal(result.items[0]?.issuedAt, "2026-12-01T10:00:00.000Z");
  assert.equal(result.items[0]?.ownerName, "Primjer vlasnik");
});

test("a member, a signed-out visitor and a bad page never reach the warnings", async () => {
  const member = fakePool("member");
  await assert.rejects(
    createModerationService(signedIn, member.pool).issued(new Headers(), 0, null),
    (error: unknown) => error instanceof AccountAccessError && error.status === 403,
  );
  assert.equal(listQueries(member.queries).length, 0);

  const guest = fakePool("owner");
  await assert.rejects(
    createModerationService(signedOut, guest.pool).issued(new Headers(), 0, null),
    (error: unknown) => error instanceof AccountAccessError && error.status === 401,
  );
  assert.equal(guest.connections(), 0);

  const wrong = fakePool("owner");
  for (const page of [-1, 1.5, 10000, Number.NaN])
    await assert.rejects(
      createModerationService(signedIn, wrong.pool).issued(new Headers(), page, null),
      (error: unknown) => error instanceof ModerationError && error.status === 400,
    );
  assert.equal(wrong.connections(), 0);
});

test("Izdate opomene is a page of the administration under Opomene", () => {
  assert.equal(issuedWarningsPath, "/administracija/opomene/izdate");
  const page = readFileSync(
    new URL("../src/app/(public)/administracija/opomene/izdate/page.tsx", import.meta.url),
    "utf8",
  );
  // The opening gate first, then the administration's own read (403 goes to /nalog).
  assert.match(page, /\{\s*await requireOpen\(\);/);
  assert.match(page, /readAdministrationPage\(issuedWarningsPath,/);
  assert.match(page, /admin\.issued\(/);
  const found = adminGroupOf(issuedWarningsPath, new URLSearchParams());
  assert.equal(found?.group.id, "warnings");
  assert.equal(found?.current, issuedWarningsPath);
  assert.ok(
    adminMenuGroups.some((group) => group.items.some((item) => item.href === issuedWarningsPath)),
  );
});

test("Nova opomena without a business picks one first; a finding or report still names it", () => {
  const page = readFileSync(
    new URL("../src/app/(public)/administracija/opomene/nova/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /\{\s*await requireOpen\(\);/);
  // Only the administration (role owner) sees the picker; others go to sign-in or the account.
  assert.match(page, /readEligibleNavigationRole\(profile\) !== "owner"\) redirect\("\/nalog"\)/);
  assert.match(
    page,
    /query\.inspekcija !== undefined \|\| query\.prijava !== undefined\) notFound\(\)/,
  );
  assert.match(page, /<WarningBusinessPicker /);
  const picker = readFileSync(
    new URL("../src/components/moderation/WarningBusinessPicker.tsx", import.meta.url),
    "utf8",
  );
  // The picker only reads published businesses (the administration's own read, owner
  // 2026-12-11) and leads to the existing new-warning screen.
  assert.match(picker, /api\.current\.warningBusinesses\(/);
  assert.match(picker, /href: newWarningPath\(business\.id\)/);
  assert.doesNotMatch(picker, /method:/);
  const service = readFileSync(
    new URL("../src/server/moderation/service.ts", import.meta.url),
    "utf8",
  );
  assert.match(service, /WHERE b\.status = 'published' AND b\.deleted_at IS NULL/);
  const warnings = adminGroupOf(issuedWarningsPath, new URLSearchParams())?.group;
  assert.equal(warnings?.action?.href, "/administracija/opomene/nova");
});

test("after signing in, the administration comes back to the warnings screens; a member does not", () => {
  const warning = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
  const owner = { id: "owner_1", role: "owner", emailVerified: true, approval: "approved" };
  const member = { id: "member_1", role: "member", emailVerified: true, approval: "approved" };
  for (const path of [
    issuedWarningsPath,
    moderationPaths.newWarning,
    `${accountWarningsPath("user_ABC-123")}?opomena=${warning}`,
  ]) {
    assert.equal(adminReturnPath(path), path);
    assert.equal(signedInReturnPath(owner, path), path);
    assert.equal(signedInReturnPath(member, path), "/nalog");
  }
  // The account page signs in again to the same open warning.
  const page = readFileSync(
    new URL("../src/app/(public)/administracija/opomene/nalog/[id]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /\{\s*await requireOpen\(\);/);
  assert.match(page, /\?opomena=\$\{open\}/);
  assert.match(page, /readAdministrationPage\(back,/);
});
