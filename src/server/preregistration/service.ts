import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { type CompletenessFacts, missingBusinessParts } from "../../lib/business-completeness";
import { importName } from "../../lib/business-import";
import { openingState } from "../../lib/opening";
import { isPackageId, type PackageId, packageBusinessLimit } from "../../lib/packages";
import {
  categoryStep,
  type EarlierFacts,
  earlierUpgrade,
  type PreregistrationFile,
  type PreregistrationPlan,
  type PreregistrationProblem,
  type PreregistrationRecord,
  type PreregistrationSnapshot,
  planPreregistrationImport,
  preregistrationEmail,
  readPreregistrationFile,
} from "../../lib/preregistration-import";
import { eraseAccountRows } from "../account-erasure";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { type AttemptRule, countAttempt } from "../auth/attempt-limit";
import { readAuthConfiguration } from "../auth/config";
import { createSmtpSender, type PreregistrationEmailSender } from "../auth/mail";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";
import { normalizeBusinessImage } from "../business-media/normalize";
import { columnMap } from "../directory/read-service";
import { removeBusinessRow } from "../directory/service";
import type { DirectoryCategory } from "../directory/types";
import { businessKeys } from "../directory/validation";
import { type PreregistrationMailBusiness, preregistrationMailCopy } from "../mail/preregistration";
import { confirmPreregisteredEmail } from "./confirm";
import { retried } from "./retry";

/**
 * Pre-registrations (the owner's decisions of 2026-11-29 and 2026-12-03; migrations 0068 and
 * 0078). The administration brings in a prepared file: every person in it gets an account and
 * the business she entered, before the app opens. Three separate steps, each asked for by the
 * administrator and none run by itself: the import, the one e-mail to the people it brought in,
 * and erasing one of them on request.
 *
 * What an imported account is: name and address from the file, an ordinary member, approved by
 * the import (the owner reviewed the list), with no password and so no way to sign in. The
 * address counts as confirmed: nobody but the administration could have put it there, and the
 * directory shows a business only for an approved account with a confirmed address. The person
 * gets in after the opening by setting a password through the ordinary recovery ("Zaboravljena
 * lozinka"), whose link goes to that address. That first access starts Basic with its free
 * first 12 months (see access.ts); the import itself sets no package and no date.
 *
 * What an imported business is: published (`status = 'published'`), with the administration's
 * decision in the directory's own audit. While the app is closed a published business is shown
 * to the administration only: every page of the app sends everyone else to "Uskoro otvaramo"
 * and every interface that reads the directory refuses them (src/server/closed-api.ts). At the
 * opening it is public with everything else. What it still lacks (`missingBusinessParts`) is
 * told to the person in the e-mail and shown to her as a checklist after the opening.
 *
 * Three rules of the directory do not fit an import and are stepped over here, and only here:
 * - a business normally belongs to an account whose person confirmed the address herself. The
 *   import writes it for an account it made, on the administration's word.
 * - a business is normally published only with a point on the map. An imported one without a
 *   point is published all the same and is simply not on the map until its owner adds it.
 * - an account normally keeps as many businesses as its package allows, counted when one is
 *   created. The import does not count: a person who registered two businesses gets both on
 *   Basic, which allows one, and none is hidden or dropped. The dry run marks such a line. The
 *   existing rule then refuses her any further business, and which one stays, or whether she
 *   gets a larger package, is the owner's decision.
 *
 * An address that already has an account: the account is left as it is, approved if it still
 * waited, and gets the business. That is done only when the address is known to be the
 * person's, which means the account's address is confirmed (or the account is one an earlier
 * import made). Registration is open to anyone, so an account with her address and no
 * confirmation may be a stranger's, with the stranger's password: such a record refuses the
 * file (`ACCOUNT_UNCONFIRMED`) until the person confirms the address or the record is left out.
 *
 * A record an earlier run brought in before migration 0078 stands in the earlier model: the
 * account waits for approval with an unconfirmed address and the business is a draft. A run of
 * its file brings it up to the current one with the same steps a fresh record takes (the account
 * approved, its address counted as confirmed, the draft published with its audit row) and
 * creates nothing: no second account or business, no password, and the business keeps its
 * content and its category as they stand. Its e-mail state is not touched, so nobody is written
 * to again because of it. A draft that cannot be published any more (removed, returned or held
 * back by the administration, under review, another account's) is left as it is and its line
 * says so; the rest of the file goes on.
 *
 * The e-mail is submitted at most once. Claiming the row records notice_sent_at before any
 * delivery. Only a confirmed delivery has both timestamps. A lost answer or interrupted
 * sender leaves the account on the administrator's list for manual follow-up.
 *
 * The import sets no verification or Halal badge and no "Vlasnica je sestra" mark, charges nothing,
 * and writes nothing of a person to a log.
 */

/** The bounds on the administrator's own presses, so a stuck page cannot hammer the server. */
export const preregistrationAttemptRules: { file: AttemptRule; notice: AttemptRule } = {
  file: { windowSeconds: 10 * 60, max: 40 },
  notice: { windowSeconds: 10 * 60, max: 40 },
};
/** How many e-mails one press sends at most; the page asks again while more wait. */
export const preregistrationNoticeBatch = 10;

/** One e-mail as its person would read it: the subject and every sentence, in order. */
export type NoticePreview = {
  /** The records of the file it is about, by their numbers; empty when the file is not at hand. */
  numbers: number[];
  /** The records it is about by their source ids, for a page that still holds the file. */
  sourceIds: string[];
  name: string;
  email: string;
  subject: string;
  lines: string[];
};
export type PreregistrationCheck =
  | { status: "invalid"; problems: PreregistrationProblem[] }
  | {
      status: "ready" | "blocked";
      plan: PreregistrationPlan;
      /**
       * The e-mail each person of the file would get after this import, including businesses
       * the account already has that belong in the message.
       * Once imported, `mails` shows the same from what the database holds.
       */
      mails: NoticePreview[];
    };

export type RunLine = {
  number: number;
  title: string;
  owner: string;
  /**
   * "created": the account and its business. "attached": a business for an account that was
   * there. "already": nothing was created, it was brought in before. "erased": brought in before
   * and erased on request, nothing created. "upgraded": brought in before in the earlier model;
   * its account is approved and its draft published now. "unpublishable": brought in before,
   * and its draft cannot be published any more; left as it is. "failed": this record was not
   * written. "skipped": not reached, because an earlier record failed.
   */
  result:
    | "created"
    | "attached"
    | "already"
    | "erased"
    | "upgraded"
    | "unpublishable"
    | "failed"
    | "skipped";
};
export type PreregistrationRun =
  | { status: "invalid"; problems: PreregistrationProblem[] }
  | { status: "blocked"; plan: PreregistrationPlan; mails: NoticePreview[] }
  | { status: "done" | "stopped"; lines: RunLine[] };

export type NoticeStatus = {
  /** People the e-mail would go to now. */
  waiting: number;
  sent: number;
  /** People whose e-mail is held back by the file. */
  held: number;
  /** Claims without a delivery confirmation, including attempts made by the old sender. */
  failed: { name: string; email: string }[];
};
export type NoticeSending = NoticeStatus & {
  /** How many went out in this press. */
  delivered: number;
  /** How many recipients are still available to claim. */
  ready: number;
};

type Logo = { bytes: Buffer; width: number; height: number };

/** Said in the directory's audit beside the publication the import made. */
export const preregistrationPublishReason =
  "Pretprijava: administracija je pregledala i odobrila listu prije uvoza.";
/** How many waiting e-mails the preview shows at most. */
export const preregistrationPreviewLimit = 200;

function previewOf(
  who: Pick<NoticePreview, "numbers" | "sourceIds" | "name" | "email">,
  businesses: readonly PreregistrationMailBusiness[],
  accountPackage: PackageId,
): NoticePreview {
  const copy = preregistrationMailCopy(businesses, accountPackage);
  return { ...who, subject: copy.subject, lines: [copy.intro, ...copy.paragraphs, copy.note] };
}

/** The e-mails a file would lead to, one per person the file lets us write to. */
type MailAccount = { id: string; email: string; package: PackageId };
type KeptBusiness = { id: string; owner: string; title: string; archived: boolean };
const noticePackage =
  "COALESCE((SELECT p.package FROM account_package p WHERE p.user_id=u.id),'basic')";

async function plannedMails(
  client: PoolClient,
  file: PreregistrationFile,
  plan: PreregistrationPlan,
  finalCategories: DirectoryCategory[],
  users: MailAccount[],
  kept: KeptBusiness[],
): Promise<NoticePreview[]> {
  const people = new Map<
    string,
    {
      who: Pick<NoticePreview, "numbers" | "sourceIds" | "name" | "email">;
      account?: MailAccount;
      additional: string[];
      created: PreregistrationMailBusiness[];
    }
  >();
  const parentIds = new Set(
    finalCategories.flatMap((item) => (item.parentId ? [item.parentId] : [])),
  );
  for (const [index, record] of file.records.entries()) {
    const line = plan.lines[index];
    if (line?.notice !== "send") continue;
    let person = people.get(record.owner.email);
    if (!person) {
      person = {
        who: { numbers: [], sourceIds: [], name: record.owner.name, email: record.owner.email },
        account: users.find((user) => user.email === record.owner.email),
        additional: [],
        created: [],
      };
      people.set(record.owner.email, person);
    }
    person.who.numbers.push(line.number);
    person.who.sourceIds.push(record.sourceId);
    if (line.createsBusiness) {
      // A later record can give the main category its first subcategory.
      const root = categoryStep(finalCategories, record.category.name, null);
      const needsSubcategory =
        !record.category.subcategory && root.kind === "found" && parentIds.has(root.category.id);
      person.created.push({
        title: record.business.title,
        category: line.category,
        city: line.city,
        gaps:
          needsSubcategory && !line.gaps.includes("subcategory")
            ? [...line.gaps, "subcategory"]
            : line.gaps,
      });
    } else if (line.state === "attach" && person.account) {
      // importRecord links the oldest owned business of the same normalised name.
      const existing = kept.find(
        (item) =>
          item.owner === person.account?.id &&
          importName(item.title) === importName(record.business.title),
      );
      if (existing) person.additional.push(existing.id);
    }
  }
  const previews: NoticePreview[] = [];
  for (const { who, account, additional, created } of people.values()) {
    const existing = account
      ? await noticeBusinesses(client, account.id, additional, [...parentIds])
      : [];
    previews.push(previewOf(who, [...existing, ...created], account?.package ?? "basic"));
  }
  return previews;
}

type NoticeBusinessRow = Omit<CompletenessFacts, "latitude" | "longitude"> & {
  title: string;
  category: string;
  latitude: number | null;
  longitude: number | null;
};
/** The businesses the import brought in for one account, with what each still lacks. */
async function noticeBusinesses(
  database: Pick<PoolClient, "query">,
  userId: string,
  additional: string[] = [],
  plannedParents: string[] = [],
): Promise<PreregistrationMailBusiness[]> {
  const { rows } = await database.query<NoticeBusinessRow>(
    `SELECT b.title, COALESCE(sc.name, c.name) AS category, b.city,
            b.address_line AS "addressLine", b.latitude, b.longitude,
            b.contact_phone AS "contactPhone", b.description, b.subcategory_id AS "subcategoryId",
            (b.category_id::text=ANY($3::text[]) OR EXISTS (SELECT 1 FROM directory_category k WHERE k.parent_id=b.category_id))
              AS "categoryHasSubcategories",
            EXISTS (SELECT 1 FROM directory_business_image i
                     WHERE i.business_id=b.id AND i.kind='logo') AS "hasLogo",
            EXISTS (SELECT 1 FROM directory_business_image i
                     WHERE i.business_id=b.id AND i.kind='cover') AS "hasCover",
            EXISTS (SELECT 1 FROM directory_business_details d
                     WHERE d.business_id=b.id AND jsonb_typeof(d.hours)='array') AS "hasHours"
       FROM directory_business b
       JOIN directory_category c ON c.id=b.category_id
       LEFT JOIN directory_category sc ON sc.id=b.subcategory_id
      WHERE b.deleted_at IS NULL AND b.status<>'archived' AND (b.id=ANY($2::uuid[]) OR b.id IN (
              SELECT r.business_id FROM preregistration_record r WHERE r.user_id=$1))
      ORDER BY b.created_at, b.id`,
    [userId, additional, plannedParents],
  );
  return rows.map((row) => ({
    title: row.title,
    category: row.category,
    city: row.city,
    gaps: missingBusinessParts(row),
  }));
}
/**
 * What decides whether a record brought in earlier is still to be brought up to the current
 * model, for `earlierUpgrade`: read the same way by the dry run and by the run. Expects the
 * record as `r`, its account as `u` and its business as `b`.
 */
const earlierFactsSql = `u.role, u.approval, r.business_created AS "businessCreated", r.published,
  b.status, b.version, b.deleted_at IS NOT NULL AS removed,
  b.owner_user_id=r.user_id AS "ownedByAccount",
  (b.suspended_at IS NOT NULL OR EXISTS (
     SELECT 1 FROM directory_moderation_audit m
      WHERE m.business_id=b.id AND m.action='moderate' AND m.next_status='draft')) AS held`;
type EarlierRow = Pick<EarlierFacts, "role" | "approval" | "businessCreated" | "published"> &
  EarlierFacts["business"] & { version: number };
function upgradeOf(row: EarlierRow) {
  const { role, approval, businessCreated, published, ...business } = row;
  return earlierUpgrade({ role, approval, businessCreated, published, business });
}

type Current = Awaited<ReturnType<ReturnType<typeof createAccountAccess>["session"]>>;

class Refused extends Error {}

function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}

export function createPreregistrations(
  auth: AuthService,
  pool: Pool,
  options: {
    /** The site's own address, for the footer of the e-mail. */
    baseURL: string;
    send: PreregistrationEmailSender;
    /** Whether the app is closed; the e-mail says it is, so it is sent only while that is true. */
    closed?: () => boolean;
    normalizeLogo?: (bytes: Uint8Array) => Promise<Logo>;
    now?: () => number;
  },
) {
  const access = createAccountAccess(auth);
  const closed =
    options.closed ?? (() => openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed);
  const normalizeLogo =
    options.normalizeLogo ?? ((bytes: Uint8Array) => normalizeBusinessImage(bytes, "logo"));

  /**
   * The administrator behind a request: a live session of an approved account with the
   * administrator's role, bound to the account the page was drawn for. Asked first, before
   * anything of the request is read.
   */
  async function operator(headers: Headers) {
    const current = await access.session(headers);
    if (!current.expectedAccountId || current.expectedAccountId !== current.userId)
      fail(401, "ACCOUNT_IDENTITY_CHANGED");
    const actor = await accountTransaction(pool, (client) =>
      access.authority(client, current, true, "read"),
    );
    return { current, id: actor.id };
  }

  async function bounded(key: string, rule: AttemptRule) {
    const decision = await countAttempt(pool, key, rule, options.now);
    if (!decision.allowed) fail(429, "TOO_MANY_REQUESTS");
  }

  async function categories(client: Pick<PoolClient, "query">) {
    return (
      await client.query<DirectoryCategory>(
        'SELECT id, name, slug, parent_id AS "parentId" FROM directory_category',
      )
    ).rows;
  }

  async function planFile(current: Current, file: PreregistrationFile, unreadable: Set<string>) {
    const emails = [...new Set(file.records.map((record) => record.owner.email))];
    const sources = file.records.map((record) => record.sourceId);
    return accountTransaction(pool, async (client) => {
      await access.authority(client, current, true, "read");
      const users = (
        await client.query<{
          id: string;
          email: string;
          role: string;
          approval: string;
          confirmed: boolean;
          founder: boolean;
          package: PackageId;
        }>(
          `SELECT u.id, lower(u.email) AS email, u.role, u.approval, u.founder,
                  (u."emailVerified" OR EXISTS (
                     SELECT 1 FROM preregistration_account a
                      WHERE a.user_id=u.id AND a.account_created)) AS confirmed,
                  ${noticePackage} AS package
             FROM auth_user u WHERE lower(u.email)=ANY($1::text[]) AND u.erased_at IS NULL`,
          [emails],
        )
      ).rows;
      const kept = (
        await client.query<KeptBusiness>(
          `SELECT id, owner_user_id AS owner, title, status='archived' AS archived
             FROM directory_business WHERE owner_user_id=ANY($1::text[]) AND deleted_at IS NULL
             ORDER BY created_at, id`,
          [users.map((user) => user.id)],
        )
      ).rows;
      const records = (
        await client.query<
          {
            sourceId: string;
            email: string | null;
            notify: boolean;
            delivery: "waiting" | "sent" | "unconfirmed";
          } & EarlierRow
        >(
          `SELECT r.source_id AS "sourceId", ${earlierFactsSql},
                  CASE WHEN u.erased_at IS NULL THEN lower(u.email) END AS email,
                  a.notify, CASE WHEN a.notice_sent_at IS NOT NULL AND a.notice_attempt_at IS NOT NULL THEN 'sent'
                                 WHEN a.notice_sent_at IS NULL AND a.notice_attempt_at IS NULL THEN 'waiting'
                                 ELSE 'unconfirmed' END AS delivery
             FROM preregistration_record r
             JOIN preregistration_account a ON a.user_id=r.user_id
             JOIN auth_user u ON u.id=r.user_id
             JOIN directory_business b ON b.id=r.business_id
            WHERE r.source_id=ANY($1::uuid[])
               OR (u.erased_at IS NULL AND lower(u.email)=ANY($2::text[]))`,
          [sources, emails],
        )
      ).rows;
      const snapshot: PreregistrationSnapshot = {
        accounts: users.map((user) => ({
          email: user.email,
          role: user.role,
          approval: user.approval,
          confirmed: user.confirmed,
          businessLimit:
            user.role !== "member" || user.founder || !isPackageId(user.package)
              ? null
              : packageBusinessLimit(user.package),
          businesses: kept
            .filter((item) => item.owner === user.id)
            .map(({ title, archived }) => ({ title, archived })),
        })),
        records: records.map((row) => {
          const upgrade = upgradeOf(row);
          return {
            sourceId: row.sourceId,
            email: row.email,
            notify: row.notify,
            delivery: row.delivery,
            ...(upgrade === "none" ? {} : { upgrade }),
          };
        }),
        categories: await categories(client),
      };
      const { categories: finalCategories, ...plan } = planPreregistrationImport(
        file,
        snapshot,
        unreadable,
      );
      const mails = await plannedMails(client, file, plan, finalCategories, users, kept);
      return { plan, mails };
    });
  }

  /** Reads and checks the file and the logos, then plans against the database. Writes nothing. */
  async function prepare(
    headers: Headers,
    bytes: Uint8Array,
  ): Promise<
    | { problems: PreregistrationProblem[] }
    | {
        who: Awaited<ReturnType<typeof operator>>;
        file: PreregistrationFile;
        plan: PreregistrationPlan;
        logos: Map<string, Logo>;
        mails: NoticePreview[];
      }
  > {
    const who = await operator(headers);
    await bounded(`preregistration:file:${who.id}`, preregistrationAttemptRules.file);
    const read = await readPreregistrationFile(bytes);
    if (!read.ok) return { problems: read.problems };
    // Every logo goes through the same normalisation as an uploaded one, before anything is
    // written: one that cannot be read refuses the file, like any other wrong field.
    const logos = new Map<string, Logo>();
    const unreadable = new Set<string>();
    for (const record of read.file.records) {
      if (!record.logo) continue;
      try {
        logos.set(record.sourceId, await normalizeLogo(record.logo.bytes));
      } catch {
        unreadable.add(record.sourceId);
      }
    }
    const { plan, mails } = await planFile(who.current, read.file, unreadable);
    return { who, file: read.file, plan, logos, mails };
  }

  /**
   * Approves an account that was there and still waited, on the administration's review of the
   * list, and notes on the import's mark of it that the import did (the mark of an account this
   * run is the first to touch is written after, with the same day).
   */
  async function approveWaiting(client: PoolClient, userId: string) {
    await client.query(
      `UPDATE auth_user SET approval='approved', "updatedAt"=clock_timestamp()
        WHERE id=$1 AND approval='pending'`,
      [userId],
    );
    await client.query(
      "UPDATE preregistration_account SET approved_at=now() WHERE user_id=$1 AND approved_at IS NULL",
      [userId],
    );
  }

  /**
   * Publishes a draft the import made, so the directory's audit holds the decision the way it
   * holds every other publication: who, from a draft at one version to published at the next.
   * A draft that is not there as it was read refuses the record.
   */
  async function publishImported(
    client: PoolClient,
    operatorId: string,
    business: { id: string; ownerId: string; version: number },
  ) {
    const moved = await client.query(
      `UPDATE directory_business SET status='published', version=version+1, published_at=now(),
              updated_at=now()
        WHERE id=$1 AND owner_user_id=$2 AND status='draft' AND version=$3
          AND deleted_at IS NULL AND suspended_at IS NULL`,
      [business.id, business.ownerId, business.version],
    );
    if (moved.rowCount !== 1) throw new Refused();
    await client.query(
      `INSERT INTO directory_moderation_audit (id, actor_user_id, business_id, action,
         previous_status, next_status, previous_version, next_version, reason)
       VALUES ($1,$2,$3,'publish','draft','published',$4,$5,$6)`,
      [
        randomUUID(),
        operatorId,
        business.id,
        business.version,
        business.version + 1,
        preregistrationPublishReason,
      ],
    );
  }

  /** One record in its own transaction. Decides again from the rows it has locked. */
  async function importRecord(
    client: PoolClient,
    operatorId: string,
    record: PreregistrationRecord,
    logo: Logo | undefined,
  ): Promise<RunLine["result"]> {
    // One import at a time, here and on any other instance: accounts, categories and records
    // are decided on what the previous record left.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      "preregistration-import",
    ]);
    const earlier = (
      await client.query<
        { user_id: string; business_id: string; email: string; erased: boolean } & EarlierRow
      >(
        `SELECT r.user_id, r.business_id, lower(u.email) AS email,
                u.erased_at IS NOT NULL AS erased, ${earlierFactsSql}
           FROM preregistration_record r
           JOIN auth_user u ON u.id=r.user_id
           JOIN directory_business b ON b.id=r.business_id
          WHERE r.source_id=$1 FOR UPDATE OF r, u`,
        [record.sourceId],
      )
    ).rows[0];
    if (earlier) {
      if (earlier.erased) return "erased";
      if (earlier.email !== record.owner.email) throw new Refused();
      // A later file may release an e-mail that was held back, or hold one that still waits.
      await client.query(
        `UPDATE preregistration_account SET notify=$2
          WHERE user_id=$1 AND notice_sent_at IS NULL AND notice_attempt_at IS NULL AND notify<>$2`,
        [earlier.user_id, record.notify],
      );
      // Brought in before 0078: up to the current model, with the steps of a fresh record. The
      // e-mail state above is all this branch does about the notice; nobody is written to again.
      const upgrade = upgradeOf(earlier);
      if (upgrade === "unpublishable") return "unpublishable";
      if (upgrade === "none") return "already";
      if (earlier.approval === "pending") await approveWaiting(client, earlier.user_id);
      // The address of an account the import made counts as confirmed (see the header); the
      // directory shows a business only for a confirmed one. Any other account keeps its own.
      await confirmPreregisteredEmail(client, earlier.user_id);
      if (earlier.businessCreated && !earlier.published && earlier.status === "draft") {
        await publishImported(client, operatorId, {
          id: earlier.business_id,
          ownerId: earlier.user_id,
          version: earlier.version,
        });
        await client.query("UPDATE preregistration_record SET published=true WHERE source_id=$1", [
          record.sourceId,
        ]);
      }
      return "upgraded";
    }

    const existing = (
      await client.query<{ id: string; role: string; approval: string; confirmed: boolean }>(
        `SELECT u.id, u.role, u.approval,
                (u."emailVerified" OR EXISTS (
                   SELECT 1 FROM preregistration_account a
                    WHERE a.user_id=u.id AND a.account_created)) AS confirmed
           FROM auth_user u
          WHERE lower(u.email)=$1 AND u.erased_at IS NULL FOR UPDATE OF u`,
        [record.owner.email],
      )
    ).rows[0];
    // An unconfirmed account that somebody registered is not known to be hers: see the header.
    if (
      existing &&
      (existing.role !== "member" || existing.approval === "suspended" || !existing.confirmed)
    )
      throw new Refused();
    const userId = existing?.id ?? randomUUID();
    // Approved here, on the administration's review of the list. The address of an account
    // made here counts as confirmed (see the header); an account that was there keeps its own.
    if (!existing)
      await client.query(
        `INSERT INTO auth_user (id, name, email, "emailVerified", role, approval)
         VALUES ($1, $2, $3, true, 'member', 'approved')`,
        [userId, record.owner.name, record.owner.email],
      );
    else if (existing.approval === "pending") await approveWaiting(client, userId);
    const approvedHere = !existing || existing.approval === "pending";
    await client.query(
      `INSERT INTO preregistration_account AS a
         (user_id, imported_by, account_created, notify, notice_id, approved_at)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::boolean THEN now() END)
       ON CONFLICT (user_id) DO UPDATE SET notify=EXCLUDED.notify
         WHERE a.notice_sent_at IS NULL AND a.notice_attempt_at IS NULL AND a.notify<>EXCLUDED.notify`,
      [userId, operatorId, !existing, record.notify, randomUUID(), approvedHere],
    );

    const own = existing
      ? (
          await client.query<{ id: string; title: string }>(
            `SELECT id, title FROM directory_business
              WHERE owner_user_id=$1 AND deleted_at IS NULL ORDER BY created_at, id`,
            [userId],
          )
        ).rows
      : [];
    const same = own.find((item) => importName(item.title) === importName(record.business.title));
    let businessId = same?.id;
    if (!businessId) {
      const list = await categories(client);
      const category = async (name: string, parent: DirectoryCategory | null) => {
        const step = categoryStep(list, name, parent);
        if (step.kind === "conflict") throw new Refused();
        if (step.kind === "found") return step.category;
        const created: DirectoryCategory = {
          id: randomUUID(),
          name: step.name,
          slug: step.slug,
          parentId: step.parentId,
        };
        // As the administration's own "new category" writes it: no special kind.
        await client.query(
          `INSERT INTO directory_category (id,name,slug,parent_id,vehicle_rental,accommodation)
           VALUES ($1,$2,$3,$4,false,false)`,
          [created.id, created.name, created.slug, created.parentId],
        );
        list.push(created);
        return created;
      };
      const root = await category(record.category.name, null);
      const sub = record.category.subcategory
        ? await category(record.category.subcategory, root)
        : null;
      businessId = randomUUID();
      const fields = {
        ...record.business,
        categoryId: sub?.parentId ?? root.id,
        subcategoryId: sub?.id ?? null,
        extraSubcategoryIds: [],
      };
      const values = [businessId, userId, ...businessKeys.map((key) => fields[key])];
      const names = ["id", "owner_user_id", ...businessKeys.map((key) => columnMap[key])];
      // Every other column keeps its default: not verified, not featured, no "Vlasnica je sestra",
      // and the access kind every business gets, which counts no time. It is written as a draft
      // at version 1 and published in the next step, as a draft of an earlier run is.
      await client.query(
        `INSERT INTO directory_business (${names.join(",")})
         VALUES (${values.map((_, index) => `$${index + 1}`).join(",")})`,
        values,
      );
      await publishImported(client, operatorId, { id: businessId, ownerId: userId, version: 1 });
      // A picture carries the version of its business as it stands (the guard of 0008).
      if (logo)
        await client.query(
          `INSERT INTO directory_business_image (business_id,kind,slot,bytes,mime,width,height,version)
           VALUES ($1,'logo',0,$2,'image/webp',$3,$4,2)`,
          [businessId, logo.bytes, logo.width, logo.height],
        );
    }
    await client.query(
      `INSERT INTO preregistration_record
         (source_id, user_id, business_id, business_created, published)
       VALUES ($1, $2, $3, $4, $4)`,
      [record.sourceId, userId, businessId, !same],
    );
    return existing ? (same ? "already" : "attached") : "created";
  }

  async function noticeStatus(client: Pick<PoolClient, "query">): Promise<NoticeStatus> {
    const row = (
      await client.query<NoticeStatus>(
        `SELECT count(*) FILTER (WHERE a.notify AND a.notice_sent_at IS NULL AND a.notice_attempt_at IS NULL)::int AS waiting,
                count(*) FILTER (WHERE a.notice_sent_at IS NOT NULL AND a.notice_attempt_at IS NOT NULL)::int AS sent,
                count(*) FILTER (WHERE NOT a.notify AND a.notice_sent_at IS NULL AND a.notice_attempt_at IS NULL)::int AS held,
                COALESCE(jsonb_agg(jsonb_build_object('name',u.name,'email',u.email) ORDER BY a.imported_at, a.user_id)
                         FILTER (WHERE (a.notice_sent_at IS NULL) <> (a.notice_attempt_at IS NULL)), '[]') AS failed
           FROM preregistration_account a JOIN auth_user u ON u.id=a.user_id
          WHERE u.erased_at IS NULL AND u.approval<>'suspended'`,
      )
    ).rows[0];
    return row ?? { waiting: 0, sent: 0, held: 0, failed: [] };
  }

  return {
    /** Who asks, or a refusal: the first thing every route does. */
    async operator(headers: Headers): Promise<{ id: string }> {
      return { id: (await operator(headers)).id };
    },

    /** The dry run: what the file would create, or why it is refused. Nothing is written. */
    async check(headers: Headers, bytes: Uint8Array): Promise<PreregistrationCheck> {
      const prepared = await prepare(headers, bytes);
      if (!("plan" in prepared)) return { status: "invalid", problems: prepared.problems };
      return {
        status: prepared.plan.blocked ? "blocked" : "ready",
        plan: prepared.plan,
        mails: prepared.mails,
      };
    },

    /**
     * The import. The whole file is checked and planned first, exactly as the dry run does, and
     * a file with any problem writes nothing. Then every record is written in its own
     * transaction, in the order of the file. A record already brought in creates nothing, so
     * the same file can be run again after a stop. A record that cannot be written stops the
     * run: what stands before it is kept, what follows it is not touched.
     */
    async run(headers: Headers, bytes: Uint8Array): Promise<PreregistrationRun> {
      const prepared = await prepare(headers, bytes);
      if (!("plan" in prepared)) return { status: "invalid", problems: prepared.problems };
      if (prepared.plan.blocked)
        return { status: "blocked", plan: prepared.plan, mails: prepared.mails };
      const lines: RunLine[] = [];
      let stopped = false;
      for (const [index, record] of prepared.file.records.entries()) {
        const line = { number: index + 1, title: record.business.title, owner: record.owner.name };
        if (stopped) {
          lines.push({ ...line, result: "skipped" });
          continue;
        }
        try {
          const result = await accountTransaction(pool, async (client) => {
            const actor = await access.authority(client, prepared.who.current, true);
            return importRecord(client, actor.id, record, prepared.logos.get(record.sourceId));
          });
          lines.push({ ...line, result });
        } catch (error) {
          // The administrator is no longer one: that is said as it is, not as a failed record.
          if (error instanceof AccountAccessError && [401, 403].includes(error.status)) throw error;
          stopped = true;
          lines.push({ ...line, result: "failed" });
        }
      }
      return { status: stopped ? "stopped" : "done", lines };
    },

    /** How many people wait for the e-mail, got it, or are held back. */
    async notices(headers: Headers): Promise<NoticeStatus> {
      const who = await operator(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, who.current, true, "read");
        return noticeStatus(client);
      });
    },

    /**
     * The e-mail each waiting person would get if it were sent now, exactly as the sending step
     * writes it: the same businesses, the same list of what is missing. Nothing is sent.
     */
    async mails(headers: Headers): Promise<NoticePreview[]> {
      const who = await operator(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, who.current, true, "read");
        const waiting = (
          await client.query<{
            id: string;
            name: string;
            email: string;
            package: PackageId;
            sourceIds: string[];
          }>(
            `SELECT u.id, u.name, u.email, ${noticePackage} AS package,
                    COALESCE((SELECT array_agg(r.source_id::text ORDER BY r.imported_at, r.source_id)
                                FROM preregistration_record r WHERE r.user_id=u.id), '{}')
                      AS "sourceIds"
               FROM preregistration_account a JOIN auth_user u ON u.id=a.user_id
              WHERE a.notify AND a.notice_sent_at IS NULL AND a.notice_attempt_at IS NULL AND u.erased_at IS NULL
                AND u.approval<>'suspended'
              ORDER BY a.imported_at, a.user_id LIMIT $1`,
            [preregistrationPreviewLimit],
          )
        ).rows;
        const previews: NoticePreview[] = [];
        for (const person of waiting)
          previews.push(
            previewOf(
              { numbers: [], sourceIds: person.sourceIds, name: person.name, email: person.email },
              await noticeBusinesses(client, person.id),
              person.package,
            ),
          );
        return previews;
      });
    },

    /**
     * "Pošalji obavijest pretprijavljenima": one e-mail to each imported person whose record
     * allows it and who has not got it. `expected` is the number the administrator saw and
     * confirmed; when it no longer holds, nothing is sent and the page shows the new number.
     * One press sends at most `preregistrationNoticeBatch`, one after another on the ordinary
     * sending path. A claim is committed before delivery. A later press skips every claim,
     * including a delivery that succeeded but could not be confirmed in the database.
     */
    async sendNotices(headers: Headers, expected: unknown): Promise<NoticeSending> {
      if (!Number.isSafeInteger(expected) || (expected as number) < 1) fail(400, "INVALID_REQUEST");
      const who = await operator(headers);
      if (!closed()) fail(409, "APP_OPEN");
      await bounded(`preregistration:notice:${who.id}`, preregistrationAttemptRules.notice);
      const before = await accountTransaction(pool, async (client) => {
        await access.authority(client, who.current, true, "read");
        return noticeStatus(client);
      });
      if (before.waiting !== expected) fail(409, "RECIPIENTS_CHANGED");
      let delivered = 0;
      for (let count = 0; count < preregistrationNoticeBatch; count++) {
        // The claim keeps a second press, or a second instance, off the same person.
        const claimed = (
          await pool.query<{ user_id: string; notice_id: string }>(
            `WITH candidate AS (
               SELECT a.user_id FROM preregistration_account a JOIN auth_user u ON u.id=a.user_id
                WHERE a.notify AND a.notice_sent_at IS NULL AND a.notice_attempt_at IS NULL
                  AND u.erased_at IS NULL AND u.approval<>'suspended'
                ORDER BY a.imported_at, a.user_id LIMIT 1 FOR UPDATE OF a SKIP LOCKED
             )
             UPDATE preregistration_account a SET notice_sent_at=now()
               FROM candidate WHERE candidate.user_id=a.user_id
             RETURNING a.user_id, a.notice_id`,
          )
        ).rows[0];
        if (!claimed) break;
        const person = (
          await pool.query<{ email: string; name: string; package: PackageId }>(
            `SELECT u.email, u.name, ${noticePackage} AS package FROM auth_user u WHERE u.id=$1 AND u.erased_at IS NULL`,
            [claimed.user_id],
          )
        ).rows[0];
        if (!person) continue;
        try {
          if (/[\r\n]/.test(person.email)) throw new Refused();
          await options.send({
            kind: "preregistration",
            to: person.email,
            url: new URL("/", options.baseURL).href,
            businesses: await noticeBusinesses(pool, claimed.user_id),
            accountPackage: person.package,
            noticeId: claimed.notice_id,
          });
          // Retrying this confirmation cannot repeat the mail. The earlier sender also left
          // both timestamps on confirmed deliveries, even if it took more than one attempt.
          await retried(() =>
            pool.query(
              `UPDATE preregistration_account SET notice_attempt_at=notice_sent_at
                WHERE user_id=$1 AND notice_attempt_at IS NULL`,
              [claimed.user_id],
            ),
          );
          delivered++;
        } catch {
          await pool.query(
            `UPDATE preregistration_account SET notice_failures=notice_failures+1
              WHERE user_id=$1 AND notice_attempt_at IS NULL`,
            [claimed.user_id],
          );
        }
      }
      const after = await noticeStatus(pool);
      return { ...after, delivered, ready: after.waiting };
    },

    /**
     * Erases one pre-registered person on her written request: her businesses are removed as
     * any business is, and the account is erased as any account is. Only for a member's account
     * whose person has never had access to the app: one the import approved (made or found)
     * that has not been in since (`first_access_at`, set at the first password or sign-in with
     * the app open), or one that still waits for approval and was never approved. Such a person
     * cannot ask in the app, and has never been able to, so the account holds nothing but what
     * registration and the import put there. An account that has been in, or that was approved
     * apart from the import, asks through itself, as every member does. `confirmed` is the
     * administrator's tick on the page.
     */
    async erase(headers: Headers, email: unknown, confirmed: unknown): Promise<void> {
      const address = preregistrationEmail(
        typeof email === "string" ? email.trim().toLowerCase() : email,
      );
      if (!address || confirmed !== true) fail(400, "INVALID_REQUEST");
      const who = await operator(headers);
      await accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, who.current, true);
        const target = (
          await client.query<{
            id: string;
            email: string;
            role: string;
            approval: string;
            approvedBefore: boolean;
            approvedByImport: boolean;
            hadAccess: boolean;
          }>(
            `SELECT u.id, u.email, u.role, u.approval,
                    a.approved_at IS NOT NULL AS "approvedByImport",
                    a.first_access_at IS NOT NULL AS "hadAccess",
                    EXISTS (SELECT 1 FROM auth_account_audit h
                             WHERE h.target_user_id=u.id
                               AND 'approved' IN (h.previous_approval, h.next_approval)
                    ) AS "approvedBefore"
               FROM auth_user u JOIN preregistration_account a ON a.user_id=u.id
              WHERE lower(u.email)=$1 AND u.erased_at IS NULL FOR UPDATE OF u`,
            [address],
          )
        ).rows[0];
        if (!target) fail(404, "PREREGISTRATION_NOT_FOUND");
        const neverIn =
          target.approval === "approved"
            ? target.approvedByImport && !target.hadAccess && !target.approvedBefore
            : target.approval === "pending" && !target.approvedBefore;
        if (target.role !== "member" || !neverIn) fail(409, "ACCOUNT_IN_USE");
        const kept = (
          await client.query<{ id: string }>(
            `SELECT id FROM directory_business
              WHERE owner_user_id=$1 AND deleted_at IS NULL ORDER BY id FOR UPDATE`,
            [target.id],
          )
        ).rows;
        for (const business of kept) await removeBusinessRow(client, business.id, actor.id);
        await eraseAccountRows(client, target, randomUUID(), actor.id);
      });
    },
  };
}

export type Preregistrations = ReturnType<typeof createPreregistrations>;

let service: Preregistrations | undefined;
export function getPreregistrations(): Preregistrations | null {
  if (service) return service;
  const auth = getAuthService(),
    pool = getAuthDatabasePool(),
    configuration = readAuthConfiguration();
  if (!auth || !pool || !configuration) return null;
  service = createPreregistrations(auth, pool, {
    baseURL: configuration.baseURL,
    send: createSmtpSender(configuration.smtp),
  });
  return service;
}
