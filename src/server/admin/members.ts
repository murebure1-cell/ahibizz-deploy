import type { PoolClient } from "pg";
import { attentionRules } from "../../lib/admin-home";
import {
  type MemberFilter,
  type MemberPage,
  type MemberRow,
  type MemberView,
  memberStages,
  membersPerPage,
} from "../../lib/admin-members";
import { csv } from "../../lib/admin-overview";
import { accountDate } from "../../lib/display-date";
import { formatMemberNumber, memberCardTier } from "../../lib/member-card";
import { packageName } from "../../lib/packages";
import { payingMemberSql } from "../billing/admin";
import { billingMode } from "../billing/config";
import { foldedSearch, privateSearchWords } from "../directory/read-service";

type Query = Pick<PoolClient, "query">;

/**
 * Every account with what the list says about it. An account stands at the first stage that
 * holds: what stops it (suspended, no confirmed address), what waits for the administration, then
 * how far its business has come. $1 the billing mode, $2 the words, $3 the digits of a phone.
 */
const members = `
  WITH owned AS (
    SELECT owner_user_id AS id, count(*)::int AS n, bool_or(status='pending') AS pending,
           bool_or(status='published') AS published,
           (array_agg(contact_phone ORDER BY created_at) FILTER (WHERE contact_phone<>''))[1] AS phone,
           string_agg(regexp_replace(contact_phone,'[^0-9]','','g'),' ') AS digits
      FROM directory_business WHERE deleted_at IS NULL AND status<>'archived' GROUP BY 1
  ), seen AS (
    SELECT id, max(at) AS at FROM (
      SELECT user_id AS id, last_seen AS at FROM account_known_device
      UNION ALL SELECT "userId", "updatedAt" FROM auth_session) visits GROUP BY 1
  ), member AS (
    SELECT u.id, u.name, u.email, u.role, u.founder, u.member_number AS number,
           u."createdAt" AS joined, seen.at AS seen,
           COALESCE(o.n,0) AS businesses, COALESCE(o.published,false) AS published, o.phone,
           (SELECT package FROM account_package p WHERE p.user_id=u.id) AS package,
           ${payingMemberSql("u.id", "$1")} AS pays,
           CASE WHEN u.role<>'member' THEN 'admin'
                WHEN u.approval='suspended' THEN 'suspended'
                WHEN NOT u."emailVerified" THEN 'email'
                WHEN u.approval='pending' THEN 'approval'
                WHEN o.pending THEN 'review'
                WHEN o.published THEN 'published'
                WHEN o.n>0 THEN 'draft' ELSE 'none' END AS stage
      FROM auth_user u LEFT JOIN owned o ON o.id=u.id LEFT JOIN seen ON seen.id=u.id
     WHERE u.erased_at IS NULL
       AND (${foldedSearch("concat_ws(' ',u.name,u.email)")} ILIKE ALL ($2::text[])
            OR ($3::text IS NOT NULL AND o.digits LIKE '%'||$3||'%'))
  )`;

const filters: Record<MemberFilter, string> = {
  svi: "true",
  odobrenje: "stage='approval'",
  email: "stage='email'",
  "email-dugo": `stage='email' AND joined < now() - interval '${attentionRules.emailDays} days'`,
  "bez-djelatnosti": "stage='none'",
  nacrt: "stage='draft'",
  objavljena: "published AND stage IN ('review','published')",
  placaju: "pays",
  suspendovani: "stage='suspended'",
};

/** "061 234 567" and "+387 61 234 567" are one number: only the part they share is compared. */
export function phoneDigits(q: string): string | null {
  if (!/^[\d\s()+/.-]+$/.test(q)) return null;
  const digits = q.replace(/\D/g, "").replace(/^(?:00387|387|0)/, "");
  return digits.length >= 5 ? digits : null;
}

type Stored = Omit<MemberRow, "membership" | "lastSeen" | "reminder"> & {
  role: string;
  founder: boolean;
  number: number;
  package: string | null;
  phone: string | null;
  joined: Date;
  seen: Date | null;
  body: string | null;
  on: string | null;
};
async function select(client: Query, { show, q }: MemberView, limit: number | null, offset = 0) {
  return (
    await client.query<Stored>(
      `${members}
       SELECT m.id, m.name, m.email, m.stage, m.businesses, m.role, m.founder, m.number, m.package, m.phone,
              m.joined, m.seen, r.body, r.remind_on::text AS "on"
         FROM member m
         LEFT JOIN LATERAL (
           SELECT body, remind_on FROM admin_member_note n
            WHERE n.user_id=m.id AND n.remind_on IS NOT NULL AND n.done_at IS NULL
            ORDER BY n.remind_on, n.created_at LIMIT 1) r ON true
        WHERE ${filters[show]}
        ORDER BY greatest(m.seen, m.joined) DESC, m.id LIMIT $4 OFFSET $5`,
      [billingMode(), privateSearchWords(q), phoneDigits(q), limit, offset],
    )
  ).rows;
}

export async function readMembers(client: Query, view: MemberView): Promise<MemberPage> {
  const rows = await select(client, view, membersPerPage, (view.page - 1) * membersPerPage);
  const { rows: counts } = await client.query<Record<MemberFilter, number>>(
    `${members} SELECT ${Object.entries(filters)
      .map(([id, where]) => `count(*) FILTER (WHERE ${where})::int AS "${id}"`)
      .join(", ")} FROM member`,
    [billingMode(), privateSearchWords(view.q), phoneDigits(view.q)],
  );
  if (!counts[0]) throw new Error("members_unavailable");
  return {
    counts: counts[0],
    rows: rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      stage: row.stage,
      businesses: row.businesses,
      membership: memberCardTier(row),
      lastSeen: row.seen?.toISOString() ?? null,
      reminder: row.body && row.on ? { body: row.body, on: row.on } : null,
    })),
  };
}

/** The same list as a table, whole: the filter and the search hold, the page does not. */
export async function membersCsv(client: Query, view: MemberView): Promise<string> {
  const rows = await select(client, view, null);
  return csv([
    [
      "broj",
      "ime",
      "email",
      "telefon",
      "dokle_je",
      "djelatnosti",
      "clanarina",
      "clan_od",
      "zadnja_prijava",
    ],
    ...rows.map((row) => {
      const tier = memberCardTier(row);
      return [
        formatMemberNumber(row.number),
        row.name,
        row.email,
        row.phone,
        memberStages[row.stage].label,
        row.businesses,
        tier && packageName(tier),
        accountDate(row.joined),
        row.seen && accountDate(row.seen),
      ];
    }),
  ]);
}
