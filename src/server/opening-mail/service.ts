import { randomBytes, randomUUID } from "node:crypto";
import { createEmailVerificationToken } from "better-auth/api";
import type { Pool, PoolClient } from "pg";
import { authReturnLinks } from "../../lib/auth-return";
import { openingState } from "../../lib/opening";
import {
  countOpeningGroups,
  type OpeningAccount,
  type OpeningMailSending,
  type OpeningMailStatus,
  type OpeningVariant,
  openingLinkSeconds,
  openingMailBatch,
  openingMailRestMinutes,
  openingMailVariant,
} from "../../lib/opening-mail";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { type AttemptRule, countAttempt } from "../auth/attempt-limit";
import { readAuthConfiguration } from "../auth/config";
import { createSmtpSender, type OpeningEmailSender } from "../auth/mail";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";
import { retried } from "../preregistration/retry";

/**
 * "AhiBizz je otvoren" (the owner's request of 2026-11-30; migration 0069). One action of the
 * administration, on its own page (/administracija/otvaranje), sends it to everyone who asked
 * for an account before the opening, each in the form that gets that person in
 * (lib/opening-mail.ts). Nothing sends it by itself, and opening the app does not either.
 *
 * - It is refused while the app is closed for the public, so nobody gets a link into a closed
 *   app ("Prvo otvori aplikaciju").
 * - The form "set-password" carries a real recovery link made for that account, the same kind
 *   of link "Zaboravljena lozinka" sends, with the same lifetime. The form "confirm" carries the
 *   sign-in library's own confirmation link. "sign-in" leads to the sign-in page.
 * - One press sends at most `openingMailBatch`. Each account is taken by a row in opening_mail
 *   before its message goes, so a second press, or a second instance, never sends it twice.
 *   A failed message stays waiting and is tried again after a short rest.
 * - Accounts made after the first press registered in an open app; they are not written to.
 *
 * Sending is "at least once", as the notice to pre-registrations: when the mail server took the
 * message and its answer was lost, a later press sends it again under the same Message-ID.
 * Nothing of a person is written to a log.
 */

export const openingMailAttemptRule: AttemptRule = { windowSeconds: 10 * 60, max: 40 };

type Candidate = OpeningAccount & {
  id: string;
  /** A failed attempt rests at the moment. */
  resting: boolean;
};

function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}

/** The facts of the accounts not yet written to, oldest first. `$1` is the rest in minutes. */
const candidateQuery = (only: string) => `
  SELECT u.id, u.role, u.founder, u.account_kind AS "accountKind", u.approval,
         u."emailVerified", u.erased_at IS NOT NULL AS erased,
         a.account_created AS "importCreated", a.notify AS "importNotify",
         EXISTS (SELECT 1 FROM auth_account c WHERE c."userId"=u.id
                  AND c."providerId"='credential' AND c.password IS NOT NULL) AS password,
         EXISTS (SELECT 1 FROM auth_account g WHERE g."userId"=u.id
                  AND g."providerId"='google') AS google,
         (m.attempt_at IS NOT NULL
           AND m.attempt_at >= now() - make_interval(mins => $1)) AS resting
    FROM auth_user u
    LEFT JOIN preregistration_account a ON a.user_id=u.id
    LEFT JOIN opening_mail m ON m.user_id=u.id
   WHERE u.erased_at IS NULL AND u.role='member' AND NOT u.founder
     AND u.approval<>'suspended' AND m.sent_at IS NULL
     AND u."createdAt" <= COALESCE((SELECT min(o.claimed_at) FROM opening_mail o), now())
     ${only}
   ORDER BY u."createdAt", u.id`;

type CandidateRow = {
  id: string;
  role: string;
  founder: boolean;
  accountKind: string;
  approval: string;
  emailVerified: boolean;
  erased: boolean;
  importCreated: boolean | null;
  importNotify: boolean | null;
  password: boolean;
  google: boolean;
  resting: boolean;
};

function candidate(row: CandidateRow): Candidate {
  return {
    id: row.id,
    role: row.role,
    founder: row.founder,
    accountKind: row.accountKind,
    erased: row.erased,
    approval: row.approval,
    emailVerified: row.emailVerified,
    imported:
      row.importCreated === null
        ? null
        : { created: row.importCreated, notify: row.importNotify === true },
    password: row.password,
    google: row.google,
    resting: row.resting,
  };
}

/** Whom the message would go to now, each with its form. */
async function recipients(client: Pick<PoolClient, "query">, only = "", values: unknown[] = []) {
  const rows = (
    await client.query<CandidateRow>(candidateQuery(only), [openingMailRestMinutes, ...values])
  ).rows;
  return rows.flatMap((row) => {
    const account = candidate(row);
    const variant = openingMailVariant(account);
    return variant ? [{ ...account, variant }] : [];
  });
}

async function readStatus(
  client: Pick<PoolClient, "query">,
  closed: boolean,
): Promise<OpeningMailStatus & { ready: number }> {
  const list = await recipients(client);
  const sent = (
    await client.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM opening_mail WHERE sent_at IS NOT NULL",
    )
  ).rows[0];
  return {
    closed,
    waiting: list.length,
    groups: countOpeningGroups(list),
    sent: sent?.n ?? 0,
    ready: list.filter((item) => !item.resting).length,
  };
}

/**
 * A recovery link for one account, the same kind the sign-in library makes for "Zaboravljena
 * lozinka" (identifier "reset-password:<token>", the account's id as the value), with its
 * lifetime. Earlier links of the account keep working until they expire, as they would.
 */
async function recoveryLink(pool: Pick<PoolClient, "query">, userId: string, origin: string) {
  const token = randomBytes(24).toString("base64url");
  await pool.query(
    `INSERT INTO auth_verification (id, identifier, value, "expiresAt")
     VALUES ($1, $2, $3, clock_timestamp() + make_interval(secs => $4))`,
    [randomUUID(), `reset-password:${token}`, userId, openingLinkSeconds],
  );
  return `${origin}/api/auth/reset-password/${token}?callbackURL=${encodeURIComponent("/nova-lozinka")}`;
}

export function createOpeningMail(
  auth: AuthService,
  pool: Pool,
  options: {
    baseURL: string;
    send: OpeningEmailSender;
    /** Whether the app is closed for the public; nothing is sent while it is. */
    closed?: () => boolean;
    now?: () => number;
  },
) {
  const access = createAccountAccess(auth);
  const origin = new URL(options.baseURL).origin;
  const closed =
    options.closed ?? (() => openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed);

  /** The administrator behind a request, bound to the account the page was drawn for. */
  async function operator(headers: Headers) {
    const current = await access.session(headers);
    if (!current.expectedAccountId || current.expectedAccountId !== current.userId)
      fail(401, "ACCOUNT_IDENTITY_CHANGED");
    const actor = await accountTransaction(pool, (client) =>
      access.authority(client, current, true, "read"),
    );
    return { current, id: actor.id };
  }

  async function status(who: Awaited<ReturnType<typeof operator>>) {
    return accountTransaction(pool, async (client) => {
      await access.authority(client, who.current, true, "read");
      return readStatus(client, closed());
    });
  }

  /** The sign-in library's own confirmation link, for an address nobody has confirmed. */
  async function confirmationLink(email: string, userId: string) {
    const { secret } = await auth.$context;
    const token = await createEmailVerificationToken(secret, email, undefined, openingLinkSeconds, {
      userId,
    });
    return `${origin}/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(authReturnLinks(null).verification)}`;
  }

  /** One account, already taken by the caller: its message, or a refusal to send it. */
  async function deliver(userId: string, mailId: string, variant: OpeningVariant) {
    const person = (
      await pool.query<{
        email: string;
        name: string;
        approval: string;
        verified: boolean;
        created: boolean;
        titles: string[];
      }>(
        `SELECT u.email, u.name, u.approval, u."emailVerified" AS verified,
                COALESCE(a.account_created, false) AS created,
                COALESCE((SELECT array_agg(b.title ORDER BY b.created_at, b.id)
                            FROM directory_business b
                           WHERE b.deleted_at IS NULL AND b.id IN (
                             SELECT r.business_id FROM preregistration_record r
                              WHERE r.user_id=u.id)), '{}') AS titles
           FROM auth_user u LEFT JOIN preregistration_account a ON a.user_id=u.id
          WHERE u.id=$1 AND u.erased_at IS NULL`,
        [userId],
      )
    ).rows[0];
    if (!person) return null;
    let url = new URL("/prijava", origin).href;
    try {
      if (/[\r\n]/.test(person.email)) throw new Error("recipient");
      if (variant === "set-password") url = await recoveryLink(pool, userId, origin);
      else if (variant === "confirm") url = await confirmationLink(person.email, userId);
      await options.send({
        kind: "opening",
        to: person.email,
        variant,
        url,
        businesses: variant === "confirm" ? [] : person.titles,
        pending: person.approval === "pending",
        confirmsAddress: variant === "set-password" && person.created && !person.verified,
        mailId,
      });
      return { ok: true as const, name: person.name };
    } catch {
      // The link stays. A failure can be one where the mail server took the message and its
      // answer was lost; the retry goes out under the same Message-ID, which some clients hide
      // as a repeat, so the first link must keep working. It was made for this account's own
      // address only and expires on its own like any recovery link; the retry carries a new one.
      return { ok: false as const, name: person.name, email: person.email };
    }
  }

  return {
    /** Who asks, or a refusal: the first thing every route does. */
    async operator(headers: Headers): Promise<{ id: string }> {
      return { id: (await operator(headers)).id };
    },

    /** The numbers on the page: who would get which form, and how many got it. */
    async status(headers: Headers): Promise<OpeningMailStatus> {
      const { ready: _ready, ...value } = await status(await operator(headers));
      return value;
    },

    /**
     * "Pošalji email o otvaranju". `expected` is the number the administrator saw and
     * confirmed; when it no longer holds, nothing is sent and the page shows the new number.
     */
    async send(headers: Headers, expected: unknown): Promise<OpeningMailSending> {
      if (!Number.isSafeInteger(expected) || (expected as number) < 1) fail(400, "INVALID_REQUEST");
      const who = await operator(headers);
      if (closed()) fail(409, "APP_CLOSED");
      const attempt = await countAttempt(
        pool,
        `opening-mail:${who.id}`,
        openingMailAttemptRule,
        options.now,
      );
      if (!attempt.allowed) fail(429, "TOO_MANY_REQUESTS");
      const before = await status(who);
      if (before.waiting !== expected) fail(409, "RECIPIENTS_CHANGED");

      const queue = (await recipients(pool)).filter((item) => !item.resting);
      let delivered = 0;
      const sentTo: string[] = [];
      const failed: OpeningMailSending["failed"] = [];
      for (const item of queue) {
        if (delivered + failed.length >= openingMailBatch) break;
        // The claim keeps a second press, or a second instance, off the same person.
        const claimed = (
          await pool.query<{ mail_id: string }>(
            `INSERT INTO opening_mail AS m (user_id, mail_id, attempt_at)
             VALUES ($1, $2, now())
             ON CONFLICT (user_id) DO UPDATE SET attempt_at = now()
               WHERE m.sent_at IS NULL
                 AND (m.attempt_at IS NULL OR m.attempt_at < now() - make_interval(mins => $3))
             RETURNING m.mail_id`,
            [item.id, randomUUID(), openingMailRestMinutes],
          )
        ).rows[0];
        if (!claimed) continue;
        // Decided again on the row as it stands now.
        const fresh = (await recipients(pool, "AND u.id=$2", [item.id]))[0];
        if (!fresh) {
          // No longer someone to write to: the claim is let go and nothing is recorded.
          await pool.query(
            "UPDATE opening_mail SET attempt_at=NULL WHERE user_id=$1 AND sent_at IS NULL",
            [item.id],
          );
          continue;
        }
        const result = await deliver(item.id, claimed.mail_id, fresh.variant);
        if (!result) continue;
        if (!result.ok) {
          await pool.query("UPDATE opening_mail SET failures=failures+1 WHERE user_id=$1", [
            item.id,
          ]);
          failed.push({ name: result.name, email: result.email });
          continue;
        }
        // The message is out: the note that it is must not be lost to a passing fault.
        await retried(() =>
          pool.query("UPDATE opening_mail SET sent_at=now() WHERE user_id=$1 AND sent_at IS NULL", [
            item.id,
          ]),
        );
        delivered++;
        sentTo.push(result.name);
      }
      const after = await readStatus(pool, closed());
      return { ...after, delivered, sentTo, failed };
    },
  };
}

export type OpeningMail = ReturnType<typeof createOpeningMail>;

let service: OpeningMail | undefined;
export function getOpeningMail(): OpeningMail | null {
  if (service) return service;
  const auth = getAuthService(),
    pool = getAuthDatabasePool(),
    configuration = readAuthConfiguration();
  if (!auth || !pool || !configuration) return null;
  service = createOpeningMail(auth, pool, {
    baseURL: configuration.baseURL,
    send: createSmtpSender(configuration.smtp),
  });
  return service;
}
