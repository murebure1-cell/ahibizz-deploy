import type { PoolClient } from "pg";
import { heldReasons } from "../../lib/admin-billing";
import { type BusinessFacts, businessStanding } from "../../lib/admin-businesses";
import type { MemberCard, MemberEvent } from "../../lib/admin-member-card";
import {
  adminBusinessPath,
  adminSectionPath,
  moderationQueuePath,
  reportPath,
  reviewReportsPath,
} from "../../lib/admin-navigation";
import { counted, kmText } from "../../lib/admin-overview";
import { creditPack, creditPackIds } from "../../lib/credits";
import { formatMemberNumber, memberCardTier } from "../../lib/member-card";
import { accountWarningsPath, type ModerationRule, moderationRules } from "../../lib/moderation";
import {
  isPackageId,
  packageIds,
  packageMonthlyChargeEurCents,
  packageMonthlyPrice,
  packageName,
} from "../../lib/packages";
import { type ReviewReportReason, reviewReportReasons } from "../../lib/reviews";
import { type SponsoredKind, sponsoredNames } from "../../lib/sponsored";
import { type SupportSubject, supportSubjects } from "../../lib/support-requests";
import { describeUserAgent } from "../auth/my-logins";
import { heldAmount } from "../billing/admin";
import { billingMode } from "../billing/config";
import { chargedKm } from "../billing/invoices";
import { businessReviewsProjection } from "../reviews/projection";

type Query = Pick<PoolClient, "query">;
/** The newest of each kind, up to this many; the history of one member is rarely longer. */
const perKind = 100;

type Told = Omit<MemberEvent, "at"> & { at: Date };
const ended = (words: string) => (/[.!?…]$/.test(words) ? words : `${words}.`);
const sentence = (words: string) => ended(words.charAt(0).toUpperCase() + words.slice(1));
/** "opis", "opis i kontakt", "naziv, opis i kontakt". */
const joined = (words: string[]) =>
  words.length < 2
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} i ${words[words.length - 1]}`;

/** What the amount of a held payment would have paid for, when it is one of our prices. */
function chargeText(amountMinor: number, currency: string | null): string {
  const membership = packageIds.find((id) => packageMonthlyChargeEurCents(id) === amountMinor);
  const pack = creditPackIds.find((id) => creditPack(id).chargeEurCents === amountMinor);
  if (currency === "EUR" && membership)
    return `${packageName(membership)}, ${kmText(packageMonthlyPrice(membership), true)}`;
  if (currency === "EUR" && pack)
    return `${creditPack(pack).credits} kredita, ${kmText(creditPack(pack).price, true)}`;
  return `${(amountMinor / 100).toFixed(2).replace(".", ",")} ${currency ?? ""}`.trim();
}

/** The newest notes; one that still asks to be remembered is never left out. */
async function readNotes(client: Query, id: string) {
  const { rows } = await client.query<{ id: string; body: string; on: string | null; at: Date }>(
    `SELECT id, body, created_at AS at,
            CASE WHEN done_at IS NULL THEN remind_on::text END AS "on"
       FROM admin_member_note WHERE user_id=$1
      ORDER BY (remind_on IS NOT NULL AND done_at IS NULL) DESC, created_at DESC LIMIT ${perKind}`,
    [id],
  );
  return {
    events: rows.map(
      (note): Told => ({
        id: note.id,
        kind: "note",
        title: "Bilješka",
        detail: note.body,
        at: note.at,
      }),
    ),
    reminders: rows
      .flatMap(({ id: note, body, on }) => (on ? [{ id: note, body, on }] : []))
      .sort((a, b) => a.on.localeCompare(b.on)),
  };
}

async function readPayments(client: Query, id: string, mode: string): Promise<Told[]> {
  const events: Told[] = [];
  const held = await client.query<{ id: string; outcome: string | null; body: string; at: Date }>(
    `SELECT id, outcome, body, received_at AS at FROM billing_webhook_inbox
      WHERE user_id=$1 AND mode=$2 AND status='held' AND resolved_at IS NULL
      ORDER BY received_at DESC LIMIT ${perKind}`,
    [id, mode],
  );
  for (const row of held.rows) {
    const { amountMinor, currency } = heldAmount(row.body);
    events.push({
      id: `held-${row.id}`,
      kind: "held",
      title: "Uplata čeka provjeru",
      detail: [
        amountMinor !== null && `${chargeText(amountMinor, currency)}.`,
        row.outcome && sentence(heldReasons[row.outcome] ?? row.outcome),
      ]
        .filter(Boolean)
        .join(" "),
      at: row.at,
      href: adminSectionPath("payments"),
    });
  }
  const paid = await client.query<{
    id: string;
    package: string | null;
    status: "succeeded" | "failed";
    gross: number;
    refunded: number;
    at: Date;
  }>(
    `SELECT p.id, COALESCE(p.package, o.package) AS package, p.status, p.gross_minor AS gross,
            p.refunded_minor AS refunded, COALESCE(p.paid_at, p.created_at) AS at
       FROM billing_payment p LEFT JOIN billing_order o ON o.id=p.order_id
      WHERE p.user_id=$1 AND p.mode=$2 AND p.gross_minor>0 AND p.status IN ('succeeded','failed')
      ORDER BY at DESC LIMIT ${perKind}`,
    [id, mode],
  );
  for (const row of paid.rows) {
    if (!isPackageId(row.package)) continue;
    const km = chargedKm(row.package, row.gross);
    events.push({
      id: `payment-${row.id}`,
      kind: "payment",
      title:
        row.status === "succeeded"
          ? `Plaćena članarina ${packageName(row.package)}`
          : `Uplata za ${packageName(row.package)} nije prošla`,
      detail:
        kmText(km, true) +
        (row.refunded > 0
          ? `, vraćeno ${kmText((km * Math.min(row.refunded, row.gross)) / row.gross, true)}`
          : ""),
      at: row.at,
    });
  }
  const credits = await client.query<{
    id: string;
    kind: "purchase" | "refund" | "spend" | "spend_reversal" | "admin";
    delta: number;
    pack: string | null;
    place: SponsoredKind | null;
    days: number | null;
    business: string | null;
    at: Date;
  }>(
    `SELECT l.id, l.kind, l.delta, o.pack, p.kind AS place, p.duration_days AS days,
            b.title AS business, l.created_at AS at
       FROM credit_ledger l LEFT JOIN credit_order o ON o.id=l.order_id
       LEFT JOIN promotion_order p ON p.id=l.promotion_order_id
       LEFT JOIN directory_business b ON b.id=p.business_id
      WHERE l.user_id=$1 AND l.mode=$2 ORDER BY l.id DESC LIMIT ${perKind}`,
    [id, mode],
  );
  for (const row of credits.rows) {
    const amount = `${Math.abs(row.delta)} kredita`;
    const pack = creditPackIds.find((known) => known === row.pack);
    const place = row.place ? sponsoredNames[row.place] : "Plaćeno mjesto";
    const [title, detail] =
      row.kind === "purchase"
        ? [`Kupljeno ${amount}`, pack ? kmText(creditPack(pack).price, true) : ""]
        : row.kind === "refund"
          ? ["Vraćena uplata za kredite", `Skinuto ${amount}`]
          : row.kind === "admin"
            ? [`Administracija: ${row.delta > 0 ? "dodano" : "skinuto"} ${amount}`, ""]
            : [
                row.kind === "spend"
                  ? `${place}${row.days ? `, ${row.days} dana` : ""}`
                  : `Vraćeno ${amount}`,
                [row.business, row.kind === "spend" ? amount : place].filter(Boolean).join(" · "),
              ];
    events.push({ id: `credit-${row.id}`, kind: "payment", title, detail, at: row.at });
  }
  return events;
}

/** Membership given or changed by hand, with the private reason that was written down. */
async function readMembershipChanges(client: Query, id: string): Promise<Told[]> {
  const { rows } = await client.query<{ version: number; to: string; reason: string; at: Date }>(
    `SELECT result_version AS version, package AS "to", reason, decided_at AS at
       FROM account_package_decision WHERE user_id=$1 ORDER BY result_version DESC LIMIT ${perKind}`,
    [id],
  );
  return rows.map((row) => ({
    id: `membership-${row.version}`,
    kind: "payment",
    title: `Članarina promijenjena u ${isPackageId(row.to) ? packageName(row.to) : row.to}`,
    detail: row.reason,
    at: row.at,
  }));
}

const revisionParts: Record<string, string> = {
  title: "naziv",
  description: "opis",
  categoryId: "kategorija",
  subcategoryId: "kategorija",
  extraSubcategoryIds: "kategorija",
  contactEmail: "kontakt",
  contactPhone: "kontakt",
  websiteUrl: "kontakt",
  addressLine: "adresa",
  city: "adresa",
  countryCode: "adresa",
  latitude: "tačka na mapi",
  longitude: "tačka na mapi",
};
/** One and several of the same step taken at once: "Objavljena djelatnost", "Objavljene 3 djelatnosti". */
const businessSteps = {
  sent: ["Djelatnost poslana na pregled", ["djelatnost", "djelatnosti", "djelatnosti"], "Poslano"],
  published: ["Objavljena djelatnost", ["djelatnost", "djelatnosti", "djelatnosti"], "Objavljeno"],
  returned: ["Djelatnost vraćena na dopunu", null, ""],
  withdrawn: ["Djelatnost skinuta s objave", null, ""],
  approved: ["Objavljene izmjene", null, ""],
  rejected: ["Izmjene vraćene", null, ""],
} as const;
type BusinessStep = keyof typeof businessSteps;

type OwnBusiness = {
  id: string;
  title: string;
  city: string | null;
  phone: string | null;
  status: BusinessFacts["status"];
  suspended: boolean;
  images: boolean;
  revision: { fields?: Record<string, unknown>; details?: unknown } | null;
  hasPin: boolean;
  hasPhoto: boolean;
  reviews: { count: number; sum: number };
  updatedAt: Date;
};
async function readBusinessSteps(
  client: Query,
  id: string,
  businesses: OwnBusiness[],
): Promise<Told[]> {
  const events: Told[] = [];
  for (const business of businesses) {
    if (business.status !== "published" || (!business.revision && !business.images)) continue;
    const changed = Object.keys(business.revision?.fields ?? {}).map(
      (key) => revisionParts[key] ?? "podaci",
    );
    if (business.revision?.details) changed.push("radno vrijeme i detalji");
    if (business.images) changed.push("slike");
    // In the order of the form, however the stored object lists its fields.
    const parts = new Set([
      ...Object.values(revisionParts).filter((part) => changed.includes(part)),
      ...changed,
    ]);
    events.push({
      id: `revision-${business.id}`,
      kind: "business",
      title: "Izmjene poslane na pregled",
      detail: `${business.title}: ${joined([...parts])}`,
      at: business.updatedAt,
      href: adminBusinessPath(business.id),
    });
  }
  const { rows } = await client.query<{
    id: string;
    businessId: string;
    title: string;
    step: BusinessStep;
    reason: string | null;
    at: Date;
  }>(
    `SELECT a.id, b.id AS "businessId", b.title, a.reason, a.created_at AS at,
            CASE WHEN a.action='approve-changes' THEN 'approved'
                 WHEN a.action='reject-changes' THEN 'rejected'
                 WHEN a.next_status='pending' THEN 'sent'
                 WHEN a.next_status='published' THEN 'published'
                 WHEN a.previous_status='published' THEN 'withdrawn' ELSE 'returned' END AS step
       FROM directory_moderation_audit a JOIN directory_business b ON b.id=a.business_id
      WHERE b.owner_user_id=$1 AND (a.action IN ('approve-changes','reject-changes')
            OR (a.action IN ('publish','moderate') AND a.previous_status<>a.next_status))
      ORDER BY a.created_at DESC LIMIT ${perKind}`,
    [id],
  );
  for (let start = 0; start < rows.length; ) {
    const row = rows[start] as (typeof rows)[number];
    const [title, several, done] = businessSteps[row.step];
    // Several listings published in one go are one line, as they were one piece of work.
    let end = start + 1;
    while (
      several &&
      rows[end]?.step === row.step &&
      row.at.getTime() - (rows[end]?.at.getTime() ?? 0) < 60_000
    )
      end++;
    const together = rows.slice(start, end);
    events.push({
      id: `business-${row.id}`,
      kind: "business",
      title:
        several && together.length > 1 ? `${done}: ${counted(together.length, several)}` : title,
      detail: together.map((item) => item.title).join(", ") + (row.reason ? `: ${row.reason}` : ""),
      at: row.at,
      ...(together.length === 1 ? { href: adminBusinessPath(row.businessId) } : {}),
    });
    start = end;
  }
  return events;
}

/** "Odgovoreno za 2 sata." */
function answeredIn(from: Date, to: Date): string {
  const minutes = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000));
  const [value, words] =
    minutes < 60
      ? [minutes, ["minutu", "minute", "minuta"] as const]
      : minutes < 60 * 24
        ? [Math.round(minutes / 60), ["sat", "sata", "sati"] as const]
        : [Math.round(minutes / (60 * 24)), ["dan", "dana", "dana"] as const];
  return `Odgovoreno za ${counted(value, words)}.`;
}
async function readReports(client: Query, id: string): Promise<Told[]> {
  const events: Told[] = [];
  const asked = await client.query<{
    id: string;
    subject: SupportSubject;
    details: string;
    answered: boolean;
    at: Date;
    resolved: Date | null;
  }>(
    `SELECT id, subject, details, answer IS NOT NULL AS answered, created_at AS at, resolved_at AS resolved
       FROM support_request WHERE actor_id=$1 ORDER BY created_at DESC LIMIT ${perKind}`,
    [id],
  );
  for (const row of asked.rows) {
    const question = row.subject === "help";
    events.push({
      id: `request-${row.id}`,
      kind: question || row.subject === "verification" ? "question" : "report",
      title: question
        ? "Pitanje za pomoć"
        : row.subject === "deletion"
          ? "Zahtjev za brisanje naloga"
          : row.subject === "verification"
            ? supportSubjects.verification
            : row.subject === "warning"
              ? "Žalba na opomenu"
              : `Poslana prijava: ${supportSubjects[row.subject].toLowerCase()}`,
      detail: [
        row.details && ended(row.details.trim()),
        !row.resolved
          ? "Čeka odgovor."
          : row.answered
            ? answeredIn(row.at, row.resolved)
            : question
              ? "Zatvoreno."
              : "Riješeno.",
      ]
        .filter(Boolean)
        .join(" "),
      at: row.at,
      ...(row.resolved ? {} : { href: reportPath(row.id) }),
    });
  }
  const { rows } = await client.query<{
    id: string;
    what: "warning" | "report" | "review";
    business: string;
    rule: string;
    sequence: number | null;
    at: Date;
  }>(
    `SELECT w.id, 'warning' AS what, b.title AS business, w.rule, w.sequence, w.issued_at AS at
       FROM business_warning w JOIN directory_business b ON b.id=w.business_id WHERE w.owner_user_id=$1
      UNION ALL
     SELECT r.id, 'report', b.title, r.rule, NULL, r.created_at
       FROM business_report r JOIN directory_business b ON b.id=r.business_id WHERE b.owner_user_id=$1
      UNION ALL
     SELECT v.id, 'review', b.title, v.reason, NULL, v.created_at
       FROM business_review_report v JOIN directory_business b ON b.id=v.business_id
      WHERE v.reporter_user_id=$1
      ORDER BY at DESC LIMIT ${perKind}`,
    [id],
  );
  for (const row of rows)
    events.push({
      id: `${row.what}-${row.id}`,
      kind: "report",
      title:
        row.what === "warning"
          ? `Opomena ${row.sequence} od 3`
          : row.what === "report"
            ? "Prijavljena djelatnost"
            : "Prijavljena lažna recenzija",
      detail: `${row.business}: ${
        row.what === "review"
          ? reviewReportReasons[row.rule as ReviewReportReason]
          : moderationRules[row.rule as ModerationRule]
      }`,
      at: row.at,
      href:
        row.what === "warning"
          ? accountWarningsPath(id)
          : row.what === "report"
            ? moderationQueuePath
            : reviewReportsPath,
    });
  return events;
}

/** How the account came to be, and what was decided about it. */
async function readAccountSteps(client: Query, id: string, joinedAt: Date): Promise<Told[]> {
  const { rows } = await client.query<{
    id: string;
    what: "approved" | "suspended" | "verified" | "unverified" | "imported" | "google";
    reason: string | null;
    at: Date;
  }>(
    `SELECT a.id::text, a.next_approval AS what, a.created_at AS at,
            CASE WHEN a.next_approval='suspended' THEN
              (SELECT s.reason FROM account_suspension s WHERE s.user_id=$1 AND s.created_at=a.created_at) END AS reason
       FROM auth_account_audit a
      WHERE a.target_user_id=$1 AND a.action='approval' AND a.next_approval IN ('approved','suspended')
      UNION ALL
     SELECT 'verification-'||result_version, CASE WHEN verified THEN 'verified' ELSE 'unverified' END,
            decided_at, reason
       FROM profile_verification_decision WHERE kind='person' AND target_id=$1
      UNION ALL
     SELECT 'import', 'imported', imported_at, NULL FROM preregistration_account
      WHERE user_id=$1 AND account_created
      UNION ALL
     SELECT 'google', 'google', "createdAt", NULL FROM auth_account
      WHERE "userId"=$1 AND "providerId"='google'
      ORDER BY at DESC LIMIT ${perKind}`,
    [id],
  );
  const titles = {
    approved: "Nalog odobren",
    suspended: "Nalog suspendovan",
    verified: "Profil verifikovan",
    unverified: "Oznaka verifikacije povučena",
  } as const;
  const events: Told[] = [];
  let origin = "Prijava emailom";
  for (const row of rows) {
    if (row.what === "imported") origin = "Iz pretprijave";
    else if (row.what === "google") {
      // Made with Google, or attached to Google later: only the first says how it began.
      if (row.at.getTime() - joinedAt.getTime() < 60_000) origin = "Prijava preko Googlea";
    } else
      events.push({
        id: `account-${row.id}`,
        kind: row.what === "suspended" ? "report" : "account",
        title: titles[row.what],
        detail: row.reason ?? "",
        at: row.at,
      });
  }
  events.push({
    id: "account",
    kind: "account",
    title: "Nalog napravljen",
    detail: origin,
    at: joinedAt,
  });
  return events;
}

/** Everything the administration sees of one member; null when there is no such account. */
export async function readMemberCard(client: Query, id: string): Promise<MemberCard | null> {
  const mode = billingMode();
  const { rows } = await client.query<{
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    role: string;
    approval: MemberCard["approval"];
    founder: boolean;
    number: number;
    joined: Date;
    package: string | null;
    city: string | null;
    freeUntil: Date | null;
    paidThrough: Date | null;
    credits: number;
    seen: Date | null;
    warnings: number;
  }>(
    `SELECT u.id, u.name, u.email, u."emailVerified", u.role, u.approval, u.founder,
            u.member_number AS number, u."createdAt" AS joined,
            (SELECT package FROM account_package WHERE user_id=u.id) AS package,
            (SELECT city FROM personal_profile WHERE user_id=u.id) AS city,
            (SELECT free_until FROM account_free_period WHERE user_id=u.id) AS "freeUntil",
            (SELECT max(paid_through) FROM billing_subscription
              WHERE user_id=u.id AND mode=$2 AND granted) AS "paidThrough",
            (SELECT COALESCE(sum(delta),0)::int FROM credit_ledger WHERE user_id=u.id AND mode=$2) AS credits,
            greatest((SELECT max(last_seen) FROM account_known_device WHERE user_id=u.id),
                     (SELECT max("updatedAt") FROM auth_session WHERE "userId"=u.id)) AS seen,
            (SELECT count(*)::int FROM business_warning WHERE owner_user_id=u.id) AS warnings
       FROM auth_user u WHERE u.id=$1 AND u.erased_at IS NULL`,
    [id, mode],
  );
  const member = rows[0];
  if (!member) return null;
  const { rows: businesses } = await client.query<OwnBusiness>(
    `SELECT b.id, b.title, b.city, b.contact_phone AS phone, b.status, b.editorial_revision AS revision,
            b.updated_at AS "updatedAt",
            EXISTS (SELECT 1 FROM business_suspension s WHERE s.business_id=b.id) AS suspended,
            EXISTS (SELECT 1 FROM directory_business_image_proposal i WHERE i.business_id=b.id) AS images,
            b.latitude IS NOT NULL AND b.longitude IS NOT NULL AS "hasPin",
            EXISTS (SELECT 1 FROM directory_business_image i
                     WHERE i.business_id=b.id AND i.kind<>'logo') AS "hasPhoto",
            ${businessReviewsProjection("b")}
       FROM directory_business b WHERE b.owner_user_id=$1 AND b.deleted_at IS NULL
      ORDER BY (b.status='archived'), b.created_at, b.id`,
    [id],
  );
  const { rows: devices } = await client.query<{ agent: string | null }>(
    `SELECT DISTINCT "userAgent" AS agent FROM auth_session WHERE "userId"=$1 AND "expiresAt">now()`,
    [id],
  );
  const notes = await readNotes(client, id);
  const events = [
    ...notes.events,
    ...(mode ? await readPayments(client, id, mode) : []),
    ...(await readMembershipChanges(client, id)),
    ...(await readBusinessSteps(client, id, businesses)),
    ...(await readReports(client, id)),
    ...(await readAccountSteps(client, id, member.joined)),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const membership = memberCardTier(member);
  return {
    id: member.id,
    name: member.name,
    email: member.email,
    emailVerified: member.emailVerified,
    administration: member.role !== "member",
    approval: member.approval,
    city: member.city ?? businesses.find((business) => business.city)?.city ?? null,
    phone: businesses.find((business) => business.phone)?.phone ?? null,
    joined: member.joined.toISOString(),
    number: formatMemberNumber(member.number),
    membership,
    paidThrough: member.paidThrough?.toISOString() ?? null,
    freeUntil:
      membership === "basic" && !member.paidThrough
        ? (member.freeUntil?.toISOString() ?? null)
        : null,
    credits: !mode || !membership ? null : member.founder ? "unlimited" : member.credits,
    lastSeen: member.seen?.toISOString() ?? null,
    devices: [
      ...new Set(
        devices.map(({ agent }) => {
          const { device, browser } = describeUserAgent(agent);
          return browser === "AhiBizz" && device ? device : "preglednik";
        }),
      ),
    ],
    warnings: member.warnings,
    reviews: businesses.reduce(
      (sum, { reviews }) => ({ count: sum.count + reviews.count, sum: sum.sum + reviews.sum }),
      { count: 0, sum: 0 },
    ),
    businesses: businesses.map((business) => {
      const { label, tone } = businessStanding({
        ...business,
        changes: business.revision !== null || business.images,
      });
      return {
        id: business.id,
        title: business.title,
        label,
        ...(tone ? { tone } : {}),
        published: business.status === "published" && !business.suspended,
      };
    }),
    reminders: notes.reminders,
    events: events.map((event) => ({ ...event, at: event.at.toISOString() })),
  };
}
