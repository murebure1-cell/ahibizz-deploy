import type { PoolClient } from "pg";
import {
  type LogFilter,
  type LogKind,
  type LogPage,
  type LogRow,
  type LogView,
  logPageSize,
} from "../../lib/admin-log";
import {
  adminBusinessPath,
  adminSectionPath,
  contentPaths,
  homeBannerPath,
  investorApplicationsPath,
  memberCardPath,
} from "../../lib/admin-navigation";
import { counted } from "../../lib/admin-overview";
import { type InvestorStatus, investorStatusLabel } from "../../lib/investment";
import { accountWarningsPath, type ModerationRule, moderationRules } from "../../lib/moderation";
import { isPackageId, packageName } from "../../lib/packages";
import { type SponsoredKind, sponsoredNames } from "../../lib/sponsored";
import { type SupportSubject, supportCaseTitle } from "../../lib/support-requests";

type Query = Pick<PoolClient, "query">;

/**
 * Every source gives the same seven columns: what was done (`step`), to whom or to what
 * (`subject`), what else is known (`detail`, a code or words), the page it leads to (`ref`), who
 * did it (`actor`) and when (`at`). A business's owner acting on her own business is not in the
 * log: it holds what the administration did.
 */
type Raw = {
  id: string;
  step: string;
  subject: string;
  detail: string | null;
  ref: string | null;
  who: string | null;
  at: Date;
};
const columns = "id, step, subject, detail, ref, actor, at";
const member = "CASE WHEN u.erased_at IS NULL THEN u.id END";
const listing = "CASE WHEN b.deleted_at IS NULL THEN b.id::text END";

const sources: Record<LogFilter, string[]> = {
  odluke: [
    `SELECT a.id::text, 'account-'||a.next_approval, u.name,
            (SELECT s.reason FROM account_suspension s
              WHERE s.user_id=u.id AND s.created_at=a.created_at),
            ${member}, a.actor_user_id, a.created_at
       FROM auth_account_audit a JOIN auth_user u ON u.id=a.target_user_id
      WHERE a.action='approval'`,
    `SELECT a.id::text, CASE WHEN a.action='approve-changes' THEN 'changes-approved'
                             WHEN a.action='reject-changes' THEN 'changes-returned'
                             WHEN a.next_status='published' THEN 'business-published'
                             WHEN a.previous_status='published' THEN 'business-withdrawn'
                             ELSE 'business-returned' END,
            b.title, a.reason, ${listing}, a.actor_user_id, a.created_at
       FROM directory_moderation_audit a JOIN directory_business b ON b.id=a.business_id
      WHERE a.actor_user_id<>b.owner_user_id
        AND (a.action IN ('approve-changes','reject-changes')
             OR (a.action IN ('publish','moderate') AND a.previous_status<>a.next_status))`,
    `SELECT a.id::text, CASE a.action WHEN 'archive' THEN 'business-hidden'
                             WHEN 'recover' THEN 'business-restored' ELSE 'business-deleted' END,
            CASE WHEN a.action='remove' THEN COALESCE(a.reason, b.title) ELSE b.title END, NULL,
            -- A deleted business has no page to open.
            CASE WHEN b.deleted_at IS NULL THEN ${listing} END, a.actor_user_id, a.created_at
       FROM directory_moderation_audit a JOIN directory_business b ON b.id=a.business_id
      WHERE a.action IN ('archive','recover','remove')`,
    `SELECT r.id::text, CASE r.status WHEN 'rejected' THEN 'reel-returned'
                                      WHEN 'removed' THEN 'reel-removed' ELSE 'reel-published' END,
            b.title, r.review_reason, ${listing}, r.reviewed_by, r.reviewed_at
       FROM business_reel r JOIN directory_business b ON b.id=r.business_id
      WHERE r.reviewed_at IS NOT NULL AND r.reviewed_by<>b.owner_user_id`,
    `SELECT s.id::text, CASE WHEN s.answer IS NULL THEN 'request-' ELSE 'answer-' END||s.subject,
            u.name, left(s.answer, 300), ${member}, s.resolved_by, s.resolved_at
       FROM support_request s JOIN auth_user u ON u.id=s.actor_id
      WHERE s.resolved_at IS NOT NULL`,
    `SELECT w.id::text, 'warning-'||w.sequence, b.title, w.rule, w.owner_user_id, w.issued_by, w.issued_at
       FROM business_warning w JOIN directory_business b ON b.id=w.business_id`,
    `SELECT r.id::text, 'report-dismissed', b.title, r.rule, ${listing}, r.decided_by, r.decided_at
       FROM business_report r JOIN directory_business b ON b.id=r.business_id
      WHERE r.status='dismissed'`,
    `SELECT i.id::text, 'finding-'||i.status, b.title, i.rule, ${listing}, i.decided_by, i.decided_at
       FROM inspection i JOIN directory_business b ON b.id=i.business_id
      WHERE i.status IN ('closed','cancelled')`,
    `SELECT r.id::text, 'review-'||r.status, b.title, r.decision_note, ${listing}, r.decided_by, r.decided_at
       FROM business_review_report r JOIN directory_business b ON b.id=r.business_id
      WHERE r.status IN ('removed','kept')`,
    // Hidden straight from Recenzije; a decision about a report has its own line above.
    `SELECT e.id::text, CASE e.action WHEN 'hide' THEN 'review-hidden' ELSE 'review-restored' END,
            b.title, e.reason, ${listing}, e.actor_user_id, e.created_at
       FROM business_review_event e JOIN business_review r ON r.id=e.review_id
       JOIN directory_business b ON b.id=r.business_id
      WHERE e.action IN ('hide','restore')
        AND NOT EXISTS (SELECT 1 FROM business_review_report rr
                         WHERE rr.review_id=e.review_id AND rr.decided_at=e.created_at)`,
    `SELECT 'verification-'||v.kind||v.target_id||'-'||v.result_version,
            CASE WHEN v.verified THEN 'verified-' ELSE 'unverified-' END||v.kind,
            COALESCE(u.name, b.title), v.reason, COALESCE(${member}, ${listing}),
            v.actor_user_id, v.decided_at
       FROM profile_verification_decision v
       LEFT JOIN auth_user u ON v.kind='person' AND u.id=v.target_id
       LEFT JOIN directory_business b ON v.kind='business' AND b.id::text=v.target_id
      WHERE v.actor_user_id IS NOT NULL AND COALESCE(u.name, b.title) IS NOT NULL`,
    `SELECT p.id::text, 'place-'||p.kind, b.title, p.note, ${listing}, p.confirmed_by, p.confirmed_at
       FROM promotion_order p JOIN directory_business b ON b.id=p.business_id
      WHERE p.confirmed_at IS NOT NULL AND p.confirmed_by<>p.owner_id`,
    `SELECT 'payment-'||i.id, 'payment', COALESCE(u.name, 'Uplata bez naloga'), i.resolution_note,
            ${member}, i.resolved_by, i.resolved_at
       FROM billing_webhook_inbox i LEFT JOIN auth_user u ON u.id=i.user_id
      WHERE i.resolved_at IS NOT NULL`,
    // Only the present state of an application is kept, and its note moves the time too.
    `SELECT i.id::text, 'investor-'||i.status, i.name, NULL, NULL, i.updated_by, i.updated_at
       FROM investor_application i WHERE i.status<>'new' AND i.updated_at IS NOT NULL`,
  ],
  promjene: [
    `SELECT 'membership-'||d.user_id||'-'||d.result_version, 'membership-'||d.package, u.name,
            d.reason, ${member}, d.actor_user_id, d.decided_at
       FROM account_package_decision d JOIN auth_user u ON u.id=d.user_id
      WHERE d.actor_user_id IS NOT NULL`,
    `SELECT a.id::text, 'business-changed', b.title, a.reason, ${listing}, a.actor_user_id, a.created_at
       FROM directory_moderation_audit a JOIN directory_business b ON b.id=a.business_id
      WHERE a.action IN ('owner-update','side-update') AND a.actor_user_id<>b.owner_user_id`,
    `SELECT a.id::text, a.action, u.name, NULL, ${member}, a.actor_user_id, a.created_at
       FROM auth_account_audit a JOIN auth_user u ON u.id=a.target_user_id
      WHERE a.action IN ('create-administration','hand-over-administration','correct-name',
                         'correct-email')`,
    `SELECT 'owner-'||o.business_id||'-'||o.result_version, 'owner-changed', b.title,
            concat_ws(' ', 'novi vlasnik je', u.name||'.', o.note), ${listing}, o.actor_user_id,
            o.created_at
       FROM directory_ownership_transfer o JOIN directory_business b ON b.id=o.business_id
       JOIN auth_user u ON u.id=o.target_user_id`,
    // One line for a day's import, however many people it brought.
    `SELECT 'import-'||max(p.imported_at), 'import', count(*)::text, NULL, NULL, p.imported_by,
            max(p.imported_at)
       FROM preregistration_account p
      GROUP BY (p.imported_at AT TIME ZONE 'Europe/Sarajevo')::date, p.imported_by`,
    `SELECT h.id::text, CASE WHEN h.active THEN 'banner' ELSE 'banner-off' END, h.title, NULL, NULL,
            COALESCE(h.updated_by, h.created_by), COALESCE(h.updated_at, h.created_at)
       FROM home_banner h`,
    `SELECT 'featured-'||b.id, 'featured', b.title, NULL, ${listing}, f.chosen_by, f.chosen_at
       FROM home_featured f JOIN directory_business b ON b.id=f.business_id`,
    `SELECT 'text-'||md5(c.source), 'text', left(c.source, 160), NULL, NULL, c.updated_by, c.updated_at
       FROM content_text c`,
    `SELECT 'article-'||a.slug, CASE WHEN a.published_at IS NULL THEN 'article-draft' ELSE 'article' END,
            a.title, NULL, NULL, NULL, a.updated_at FROM blog_article a`,
    `SELECT 'post-'||s.id, 'post', b.title, NULL, ${listing}, s.published_by, s.published_at
       FROM social_post s JOIN directory_business b ON b.id=s.business_id
      WHERE s.published_at IS NOT NULL`,
  ],
};

/** The step's words and its icon; `href` where the line does not lead to a member or a business. */
type Words = { kind: LogKind; what: string; href?: string };
const steps: Record<string, Words> = {
  "account-approved": { kind: "member", what: "Nalog odobren" },
  "account-suspended": { kind: "member", what: "Nalog suspendovan" },
  "business-published": { kind: "business", what: "Djelatnost objavljena" },
  "business-returned": { kind: "business", what: "Djelatnost vraćena na dopunu" },
  "business-withdrawn": { kind: "business", what: "Djelatnost skinuta s objave" },
  "changes-approved": { kind: "business", what: "Izmjene objavljene" },
  "changes-returned": { kind: "business", what: "Izmjene vraćene" },
  "business-hidden": { kind: "business", what: "Djelatnost sakrivena" },
  "business-restored": { kind: "business", what: "Djelatnost vraćena iz arhive" },
  "business-deleted": { kind: "business", what: "Djelatnost izbrisana" },
  "owner-changed": { kind: "business", what: "Promijenjen vlasnik djelatnosti" },
  "business-changed": { kind: "business", what: "Promijenjeni podaci djelatnosti" },
  "reel-published": { kind: "reel", what: "Reel objavljen" },
  "reel-returned": { kind: "reel", what: "Reel vraćen" },
  "reel-removed": { kind: "reel", what: "Reel uklonjen" },
  "report-dismissed": { kind: "report", what: "Prijava djelatnosti odbačena" },
  "finding-closed": { kind: "report", what: "Nalaz inspektora zatvoren bez opomene" },
  "finding-cancelled": { kind: "report", what: "Obilazak otkazan" },
  "review-removed": { kind: "report", what: "Recenzija uklonjena" },
  "review-hidden": { kind: "report", what: "Recenzija sakrivena" },
  "review-restored": { kind: "report", what: "Recenzija vraćena" },
  "review-kept": { kind: "report", what: "Recenzija ostavljena" },
  "verified-person": { kind: "member", what: "Profil verifikovan" },
  "unverified-person": { kind: "member", what: "Oznaka verifikacije povučena" },
  "verified-business": { kind: "business", what: "Djelatnost verifikovana" },
  "unverified-business": { kind: "business", what: "Oznaka verifikacije povučena" },
  payment: { kind: "payment", what: "Uplata provjerena" },
  "correct-name": { kind: "member", what: "Ispravljeno ime člana" },
  "correct-email": { kind: "member", what: "Ispravljen email člana" },
  "create-administration": { kind: "administration", what: "Napravljen nalog administracije" },
  "hand-over-administration": { kind: "administration", what: "Administracija predata" },
  import: { kind: "member", what: "Uvezene pretprijave" },
  banner: { kind: "content", what: "Baner na početnoj", href: homeBannerPath },
  "banner-off": { kind: "content", what: "Baner na početnoj ugašen", href: homeBannerPath },
  featured: { kind: "content", what: "Istaknuto na početnoj" },
  text: { kind: "content", what: "Promijenjen tekst", href: contentPaths.translations },
  article: { kind: "content", what: "Članak na blogu", href: contentPaths.articles },
  "article-draft": { kind: "content", what: "Nacrt članka", href: contentPaths.articles },
  post: { kind: "content", what: "Objavljeno na mrežama" },
};

/** One line in words. `detail` is a code for warnings and reports, and words for the others. */
function told({ id, step, subject, detail, ref, who, at }: Raw): LogRow {
  const [first = "", ...rest] = step.split("-");
  const last = rest.join("-");
  const about = { id, who, at: at.toISOString() };
  const named = (words: string | null) => (words ? `${subject}: ${words}` : subject);
  const broken = () => named(moderationRules[detail as ModerationRule]);
  if (first === "answer" || first === "request")
    return {
      ...about,
      kind: "request",
      what: detail ? "Poslan odgovor" : last === "help" ? "Zatvoreno bez odgovora" : "Riješeno",
      subject: detail ? named(detail) : supportCaseTitle(last as SupportSubject, subject),
      href: ref && memberCardPath(ref),
    };
  if (first === "warning")
    return {
      ...about,
      kind: "report",
      what: `Opomena ${last} od 3`,
      subject: broken(),
      href: ref && accountWarningsPath(ref),
    };
  if (first === "investor")
    return {
      ...about,
      kind: "investor",
      what: `Prijava investitora: ${investorStatusLabel(last as InvestorStatus).toLowerCase()}`,
      subject,
      href: investorApplicationsPath,
    };
  if (first === "membership")
    return {
      ...about,
      kind: "payment",
      what: `Članarina promijenjena u ${isPackageId(last) ? packageName(last) : last}`,
      subject: named(detail),
      href: ref && memberCardPath(ref),
    };
  if (first === "place")
    return {
      ...about,
      kind: "payment",
      what: `Pušteno plaćeno mjesto: ${sponsoredNames[last as SponsoredKind].toLowerCase()}`,
      subject: named(detail),
      href: ref && adminBusinessPath(ref),
    };
  const words = steps[step] ?? { kind: "content", what: step };
  return {
    ...about,
    kind: words.kind,
    what: words.what,
    subject:
      step === "import"
        ? counted(Number(subject), ["osoba", "osobe", "osoba"])
        : step === "report-dismissed" || first === "finding"
          ? broken()
          : named(detail),
    href:
      words.href ??
      (step === "payment"
        ? `${adminSectionPath("payments")}${ref ? `&clan=${encodeURIComponent(ref)}` : ""}`
        : ref &&
          (/^[0-9a-f-]{36}$/.test(ref) && words.kind !== "member" && words.kind !== "administration"
            ? adminBusinessPath(ref)
            : memberCardPath(ref))),
  };
}

/** One page of the log, newest first. */
export async function readLog(client: Query, { show, page }: LogView): Promise<LogPage> {
  const count = await client.query<{ total: number }>(
    `SELECT (${sources[show]
      .map((source) => `(SELECT count(*) FROM (${source}) one)`)
      .join("+")})::int AS total`,
  );
  // Each source gives no more than this page can need, so a long history is not sorted whole.
  const { rows } = await client.query<Raw>(
    `SELECT l.id, l.step, l.subject, l.detail, l.ref, w.name AS who, l.at
       FROM (${sources[show]
         .map(
           (source) => `(SELECT * FROM (${source}) one(${columns}) ORDER BY at DESC, id LIMIT $1)`,
         )
         .join(" UNION ALL ")}) l
       LEFT JOIN auth_user w ON w.id=l.actor
      ORDER BY l.at DESC, l.id LIMIT $2 OFFSET $3`,
    [page * logPageSize, logPageSize, (page - 1) * logPageSize],
  );
  return { rows: rows.map(told), total: count.rows[0]?.total ?? 0 };
}
