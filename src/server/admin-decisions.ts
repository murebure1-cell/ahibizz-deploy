import type { PoolClient } from "pg";
import type { AdminDecisions, BusinessFacts, DecisionRow } from "../lib/admin-overview";
import { msg } from "../lib/i18n/translate";
import { localToday } from "./admin-overview";

type Query = Pick<PoolClient, "query">;
const perKind = 100;
const subjects: Record<string, string> = {
  deletion: msg("Brisanje naloga"),
  person: msg("Prijava osobe"),
  business: msg("Prijava djelatnosti"),
  review: msg("Prijava recenzije"),
  conversation: msg("Prijava razgovora"),
  reel: msg("Prijava reela"),
  help: msg("Pitanje za pomoć"),
};
const iso = (value: Date | string) => new Date(value).toISOString();
const clip = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
function duration(ms: number | null) {
  if (!ms) return "";
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
/** "Sarajevo local day" for an instant column. */
const today = (column: string) =>
  `(${column} AT TIME ZONE 'Europe/Sarajevo')::date = ${localToday}`;

type FactsRow = {
  id: string;
  category: string;
  city: string | null;
  address: string | null;
  has_pin: boolean;
  description_length: number;
  photos: number;
  has_logo: boolean;
  owner_name: string;
  package: BusinessFacts["package"];
  verified: boolean;
  status: BusinessFacts["status"];
  submitted_at: Date | null;
};
/** What the drawer checks before publishing, for the businesses on the board. */
export async function readBusinessFacts(
  client: Query,
  ids: string[],
): Promise<Map<string, BusinessFacts>> {
  if (!ids.length) return new Map();
  const { rows } = await client.query<FactsRow>(
    `SELECT b.id, c.name AS category, NULLIF(btrim(b.city),'') AS city,
            NULLIF(btrim(b.address_line),'') AS address, b.latitude IS NOT NULL AS has_pin,
            char_length(COALESCE(btrim(b.description),''))::int AS description_length,
            (SELECT count(*)::int FROM directory_business_image i WHERE i.business_id=b.id AND i.kind<>'logo') AS photos,
            EXISTS (SELECT 1 FROM directory_business_image i WHERE i.business_id=b.id AND i.kind='logo') AS has_logo,
            u.name AS owner_name,
            CASE WHEN u.role='owner' OR u.founder OR u.account_kind='administration' THEN NULL
                 ELSE COALESCE(p.package,'basic') END AS package,
            b.is_verified AS verified, b.status,
            (SELECT max(a.created_at) FROM directory_moderation_audit a
              WHERE a.business_id=b.id AND a.next_status='pending'
                AND a.action <> 'clear-women-only') AS submitted_at
     FROM directory_business b
     JOIN directory_category c ON c.id=b.category_id
     JOIN auth_user u ON u.id=b.owner_user_id
     LEFT JOIN account_package p ON p.user_id=u.id
     WHERE b.id=ANY($1::uuid[])`,
    [ids],
  );
  return new Map(
    rows.map((row) => [
      row.id,
      {
        category: row.category,
        city: row.city,
        address: row.address,
        hasPin: row.has_pin,
        descriptionLength: row.description_length,
        photos: row.photos,
        hasLogo: row.has_logo,
        ownerName: row.owner_name,
        package: row.package,
        verified: row.verified,
        status: row.status,
        submittedAt: row.submitted_at ? iso(row.submitted_at) : null,
      },
    ]),
  );
}

type Raw = Omit<DecisionRow, "at" | "business"> & { at: Date };

/**
 * One board over every queue the administration decides: waiting (oldest first), returned and
 * waiting for the owner, and decided today. Only what a table records is shown.
 */
export async function readAdminDecisionRows(client: Query): Promise<AdminDecisions> {
  const rows: Raw[] = [];
  let truncated = false;
  const take = <T>(list: T[]) => {
    if (list.length > perKind) truncated = true;
    return list.slice(0, perKind);
  };

  const accounts = await client.query<{
    id: string;
    name: string;
    verified: boolean;
    at: Date;
  }>(
    `SELECT id, name, "emailVerified" AS verified, "createdAt" AS at FROM auth_user
     WHERE approval='pending' AND role='member' AND erased_at IS NULL
     ORDER BY "createdAt", id LIMIT ${perKind * 2 + 1}`,
  );
  const ready = accounts.rows.filter((row) => row.verified);
  const unconfirmed = accounts.rows.filter((row) => !row.verified);
  for (const row of take(ready))
    rows.push({
      kind: "nalog",
      id: row.id,
      title: row.name,
      detail: msg("Registracija · email potvrđen"),
      at: row.at,
      column: "novo",
      outcome: null,
      reason: null,
      readOnly: false,
      businessId: null,
    });
  for (const row of take(unconfirmed))
    rows.push({
      kind: "nalog",
      id: row.id,
      title: row.name,
      detail: msg("Čeka potvrdu emaila"),
      at: row.at,
      column: "dopuna",
      outcome: null,
      reason: null,
      readOnly: true,
      businessId: null,
    });

  // Since the opening (6. 12.) accounts are approved at once; one whose address is not confirmed
  // cannot sign in. It waits for the administration to send a new link (Danas, Članovi).
  const unconfirmedNew = await client.query<{ id: string; name: string; email: string; at: Date }>(
    `SELECT id, name, email, "createdAt" AS at FROM auth_user
     WHERE approval='approved' AND NOT "emailVerified" AND role='member' AND erased_at IS NULL
       AND "createdAt" > clock_timestamp() - interval '30 days'
     ORDER BY "createdAt", id LIMIT ${perKind + 1}`,
  );
  for (const row of take(unconfirmedNew.rows))
    rows.push({
      kind: "nalog",
      id: row.id,
      title: row.name,
      detail: `Nije potvrdio e-mail · ${row.email}`,
      at: row.at,
      column: "novo",
      outcome: null,
      reason: null,
      readOnly: true,
      businessId: null,
    });
  const businesses = await client.query<{
    id: string;
    title: string;
    status: string;
    revision: boolean;
    images: boolean;
    at: Date;
  }>(
    `SELECT b.id, b.title, b.status, b.editorial_revision IS NOT NULL AS revision,
            images.business_id IS NOT NULL AS images,
            -- A new listing waits since it was sent: the latest move into "pending" in the
            -- audit (created as pending: its creation). updated_at moves with any later change
            -- (hours, location, a mark) and made an old request read "upravo".
            least(CASE WHEN b.status='pending'
                         THEN COALESCE((SELECT max(a.created_at) FROM directory_moderation_audit a
                                         WHERE a.business_id=b.id AND a.next_status='pending'
                                           AND a.previous_status IS DISTINCT FROM 'pending'),
                                       b.created_at)
                       WHEN b.editorial_revision IS NOT NULL THEN b.updated_at END,
                  images.oldest) AS at
     FROM directory_business b
     LEFT JOIN (SELECT business_id, min(updated_at) AS oldest FROM directory_business_image_proposal GROUP BY business_id) images
       ON images.business_id=b.id
     WHERE b.deleted_at IS NULL AND (b.status='pending' OR b.editorial_revision IS NOT NULL OR images.business_id IS NOT NULL)
     ORDER BY 6, b.id LIMIT ${perKind + 1}`,
  );
  for (const row of take(businesses.rows))
    rows.push({
      kind: "djelatnost",
      id: row.id,
      title: row.title,
      detail:
        row.status === "pending"
          ? msg("Nova djelatnost")
          : row.revision && row.images
            ? msg("Izmjene i nove slike")
            : row.revision
              ? msg("Izmjene objavljene djelatnosti")
              : msg("Nove slike"),
      at: row.at,
      column: "novo",
      outcome: null,
      reason: null,
      readOnly: false,
      businessId: row.status === "draft" ? null : row.id,
    });
  // Sent back to the owner with a reason, still a draft: waiting for the owner to complete it.
  const returned = await client.query<{ id: string; title: string; reason: string; at: Date }>(
    `SELECT b.id, b.title, a.reason, a.created_at AS at
     FROM directory_business b
     JOIN LATERAL (SELECT * FROM directory_moderation_audit a WHERE a.business_id=b.id
                     -- Clearing "Samo za žene" (0074) is no decision on the listing itself.
                     AND a.action <> 'clear-women-only'
                   ORDER BY a.created_at DESC, a.id LIMIT 1) a ON true
     WHERE b.deleted_at IS NULL AND b.status='draft' AND a.next_status='draft'
       AND a.previous_status='pending' AND a.actor_user_id<>b.owner_user_id AND a.reason IS NOT NULL
       AND a.created_at > clock_timestamp() - interval '30 days'
     ORDER BY a.created_at, b.id LIMIT ${perKind + 1}`,
  );
  for (const row of take(returned.rows))
    rows.push({
      kind: "djelatnost",
      id: row.id,
      title: row.title,
      detail: msg("Vraćeno vlasniku"),
      at: row.at,
      column: "dopuna",
      outcome: null,
      reason: row.reason,
      readOnly: true,
      businessId: null,
    });

  const reels = await client.query<{
    id: string;
    business_id: string;
    business: string;
    title: string;
    duration_ms: number | null;
    status: string;
    reason: string | null;
    at: Date;
  }>(
    `SELECT r.id, r.business_id, b.title AS business, r.title, r.duration_ms, r.status,
            r.review_reason AS reason, CASE WHEN r.status='pending' THEN r.created_at ELSE r.reviewed_at END AS at
     FROM business_reel r JOIN directory_business b ON b.id=r.business_id
     -- A deleted business's Reels leave the board, as they leave the Reels queue (reels/service.ts).
     WHERE b.deleted_at IS NULL
       AND (r.status='pending'
        OR (r.status='rejected' AND r.reviewed_at > clock_timestamp() - interval '14 days'))
     ORDER BY 8, r.id LIMIT ${perKind * 2 + 1}`,
  );
  const pendingReels = reels.rows.filter((row) => row.status === "pending");
  for (const row of take(pendingReels))
    rows.push({
      kind: "reel",
      id: row.id,
      title: row.business,
      detail: [`Reel ${duration(row.duration_ms)}`.trim(), `„${clip(row.title, 60)}”`].join(" · "),
      at: row.at,
      column: "novo",
      outcome: null,
      reason: null,
      readOnly: false,
      businessId: row.business_id,
    });
  for (const row of take(reels.rows.filter((item) => item.status === "rejected")))
    rows.push({
      kind: "reel",
      id: row.id,
      title: row.business,
      detail: `Vraćen · „${clip(row.title, 60)}”`,
      at: row.at,
      column: "dopuna",
      outcome: null,
      reason: row.reason,
      readOnly: true,
      businessId: row.business_id,
    });

  const reports = await client.query<{ id: string; subject: string; details: string; at: Date }>(
    `SELECT id, subject, details, created_at AS at FROM support_request
     WHERE resolved_at IS NULL ORDER BY created_at, id LIMIT ${perKind + 1}`,
  );
  for (const row of take(reports.rows))
    rows.push({
      kind: "prijava",
      id: row.id,
      title: subjects[row.subject] ?? "Zahtjev",
      detail: clip(row.details.replace(/\s+/g, " ").trim(), 120),
      at: row.at,
      column: "novo",
      outcome: null,
      reason: null,
      readOnly: false,
      businessId: null,
    });

  const investors = await client.query<{ id: string; name: string; town: string; at: Date }>(
    `SELECT id, name, town, created_at AS at FROM investor_application
     WHERE status='new' ORDER BY created_at, id LIMIT ${perKind + 1}`,
  );
  for (const row of take(investors.rows))
    rows.push({
      kind: "investitor",
      id: row.id,
      title: row.name,
      detail: `Prijava investitora · ${row.town}`,
      at: row.at,
      column: "novo",
      outcome: null,
      reason: null,
      readOnly: false,
      businessId: null,
    });

  // Decided today, on the Sarajevo calendar.
  const done = await client.query<{
    kind: DecisionRow["kind"];
    id: string;
    title: string;
    detail: string;
    outcome: "odobreno" | "vraceno" | null;
    reason: string | null;
    business_id: string | null;
    at: Date;
  }>(
    `(SELECT 'nalog' AS kind, u.id, u.name AS title, 'Nalog' AS detail,
             CASE WHEN a.next_approval='approved' THEN 'odobreno' ELSE 'vraceno' END AS outcome,
             NULL::text AS reason, NULL::uuid AS business_id, a.created_at AS at
      FROM auth_account_audit a JOIN auth_user u ON u.id=a.target_user_id
      WHERE a.action='approval' AND ${today("a.created_at")})
     UNION ALL
     (SELECT 'djelatnost', b.id::text, b.title,
             CASE a.action WHEN 'approve-changes' THEN 'Izmjene' WHEN 'reject-changes' THEN 'Izmjene' ELSE 'Djelatnost' END,
             CASE WHEN a.action='approve-changes' OR (a.action IN ('publish','moderate') AND a.next_status='published')
                  THEN 'odobreno' ELSE 'vraceno' END,
             a.reason, CASE WHEN b.status='draft' THEN NULL ELSE b.id END, a.created_at
      FROM directory_moderation_audit a JOIN directory_business b ON b.id=a.business_id
      WHERE a.action IN ('publish','moderate','approve-changes','reject-changes')
        AND a.actor_user_id<>b.owner_user_id AND ${today("a.created_at")})
     UNION ALL
     (SELECT 'reel', r.id::text, b.title, 'Reel',
             CASE WHEN r.status IN ('published','expired') THEN 'odobreno' ELSE 'vraceno' END,
             r.review_reason, b.id, r.reviewed_at
      FROM business_reel r JOIN directory_business b ON b.id=r.business_id
      WHERE r.reviewed_at IS NOT NULL AND r.reviewed_by IS NOT NULL AND ${today("r.reviewed_at")})
     UNION ALL
     (SELECT 'prijava', s.id::text, CASE s.subject ${Object.entries(subjects)
       .map(([key, value]) => `WHEN '${key}' THEN '${value}'`)
       .join(" ")} ELSE 'Zahtjev' END, 'Riješeno', 'odobreno', NULL, NULL, s.resolved_at
      FROM support_request s WHERE s.resolved_at IS NOT NULL AND ${today("s.resolved_at")})
     UNION ALL
     (SELECT 'investitor', i.id::text, i.name, i.status,
             -- An application is no contract. updated_at also moves when only the note changes,
             -- so the card names the present state and never says it was approved today.
             CASE i.status WHEN 'accepted' THEN 'odobreno' WHEN 'declined' THEN 'vraceno' END,
             NULL, NULL, i.updated_at
      FROM investor_application i
      WHERE i.status<>'new' AND i.updated_at IS NOT NULL AND ${today("i.updated_at")})
     ORDER BY at DESC LIMIT ${perKind + 1}`,
  );
  for (const row of take(done.rows))
    rows.push({
      kind: row.kind,
      id: row.id,
      title: row.title,
      detail:
        row.kind === "investitor" ? msg("Prijava investitora · izmijenjena danas") : row.detail,
      at: row.at,
      column: "rijeseno",
      outcome: row.outcome,
      reason: row.reason,
      readOnly: true,
      businessId: row.business_id,
    });

  const facts = await readBusinessFacts(
    client,
    rows
      .filter((row) => row.kind === "djelatnost" && row.column !== "rijeseno")
      .map((row) => row.id),
  );
  const result: DecisionRow[] = rows
    .map((row) => ({
      ...row,
      at: iso(row.at),
      business:
        row.kind === "djelatnost" && row.column !== "rijeseno" ? (facts.get(row.id) ?? null) : null,
    }))
    .sort((a, b) =>
      a.column === "rijeseno" && b.column === "rijeseno"
        ? Date.parse(b.at) - Date.parse(a.at)
        : Date.parse(a.at) - Date.parse(b.at),
    );
  return {
    rows: result,
    open: result.filter((row) => row.column === "novo").length,
    truncated,
  };
}
