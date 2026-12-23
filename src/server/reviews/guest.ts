import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { type GuestReviewSent, readGuestReview } from "../../lib/reviews";
import { type AttemptRule, countAttempt } from "../auth/attempt-limit";
import { queueModerationMail, reviewTokenHash } from "../moderation/mail";
import { queueReviewNotice } from "../notice-mail";
import { mailTries } from "../system-log";
import { reviewBusinessEligibility } from "./projection";
import { deleteGuestReviews, normalizedProof, storeProof, transaction } from "./service";
import { fail } from "./validation";

/**
 * A review from a guest without an account (the owner's decision of 2026-11-30; migration 0072;
 * spec docs/OPOMENE-I-RECENZIJE.md 5.7). The review is stored unpublished; the mail worker sends
 * the guest a link, and the review counts only once the guest has opened it and tapped "Objavi
 * recenziju". The address is never published and never shown to the business.
 *
 * The bounds copy the investors' applications (src/server/investment/applications.ts): per
 * address (an HMAC of it, never the value), per sender where the ingress guard is trusted to name
 * the client, and a day's ceiling for all guests that counts only reviews really stored. A repeat
 * from the same address for the same business, an address whose member account already reviewed
 * it, or the business owner's own address, stores nothing and answers as sent with a decoy upload
 * token that is never stored (a proof sent with it is refused as expired), so the answer to the
 * review itself never tells whether an address is known.
 */
export const guestReviewAttemptRules: {
  address: AttemptRule;
  sender: AttemptRule;
  everyone: AttemptRule;
  confirm: AttemptRule;
} = {
  address: { windowSeconds: 24 * 60 * 60, max: 3 },
  sender: { windowSeconds: 60 * 60, max: 10 },
  everyone: { windowSeconds: 24 * 60 * 60, max: 200 },
  confirm: { windowSeconds: 60 * 60, max: 30 },
};
/** A repeated send re-sends the confirmation at most this often. */
export const guestRepeatMinutes = 10;
/** The guest may add a proof for this long after sending the review. */
export const guestUploadMinutes = 30;
/** Unconfirmed guest reviews are deleted after this many days. */
export const unconfirmedGuestDays = 7;

export type GuestReviewSubmission =
  | GuestReviewSent
  | { sent: false; retryAfter: number; bound: "sender" | "everyone" };

const token = /^[A-Za-z0-9_-]{43}$/;

/** The answer for an address that stores nothing: shaped like a new review's, its token unknown. */
const decoy = (): GuestReviewSent => ({
  sent: true,
  uploadToken: randomBytes(32).toString("base64url"),
});

/** One review each: a member with this confirmed address already reviewed the business. */
async function memberReviewed(client: PoolClient, businessId: string, email: string) {
  const member = await client.query(
    `SELECT 1 FROM business_review r JOIN auth_user u ON u.id=r.author_user_id
     WHERE r.business_id=$1 AND lower(u.email)=$2 AND u."emailVerified" AND NOT r.withdrawn`,
    [businessId, email],
  );
  return Boolean(member.rowCount);
}

export function createGuestReviews(pool: Pool, options: { secret: string; now?: () => number }) {
  const hmac = (value: string) => createHmac("sha256", options.secret).update(value).digest("hex");

  async function counted(key: string, rule: AttemptRule) {
    const decision = await countAttempt(pool, key, rule, options.now);
    return decision.allowed ? null : decision.retryAfter;
  }

  return {
    async submit(
      businessId: string,
      input: unknown,
      sender: string | null = null,
    ): Promise<GuestReviewSubmission> {
      const read = readGuestReview(input);
      if (!read.ok) fail(400, "INVALID_REVIEW_INPUT");
      const review = read.value;
      const digest = hmac(review.email);
      const own: [string, AttemptRule][] = [
        [`guest-review:address:${digest}`, guestReviewAttemptRules.address],
      ];
      if (sender && sender.length <= 64)
        own.push([`guest-review:sender:${hmac(sender)}`, guestReviewAttemptRules.sender]);
      for (const [key, rule] of own) {
        const retryAfter = await counted(key, rule);
        if (retryAfter !== null) return { sent: false, retryAfter, bound: "sender" };
      }
      return transaction(pool, async (client): Promise<GuestReviewSubmission> => {
        // Two sends from one address to one business wait for each other.
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
          `guest-review:${businessId}:${digest}`,
        ]);
        const target = (
          await client.query<{ ownerEmail: string }>(
            `SELECT lower(o.email) AS "ownerEmail" FROM directory_business b
             JOIN auth_user o ON o.id=b.owner_user_id
             WHERE b.id=$1 AND ${reviewBusinessEligibility} FOR SHARE OF b`,
            [businessId],
          )
        ).rows[0];
        if (!target) fail(404, "BUSINESS_NOT_FOUND");
        // The owner's own address: nothing is stored, and the answer looks the same.
        if (target.ownerEmail === review.email) return decoy();
        if (await memberReviewed(client, businessId, review.email)) return decoy();
        const existing = (
          await client.query<{ id: string; confirmed: boolean }>(
            `SELECT id, guest_confirmed_at IS NOT NULL AS confirmed FROM business_review
             WHERE business_id=$1 AND guest_email=$2 AND author_user_id IS NULL FOR UPDATE`,
            [businessId, review.email],
          )
        ).rows[0];
        if (existing) {
          // Still waiting for its link: send it again, at most every ten minutes, never twice.
          if (!existing.confirmed)
            await client.query(
              `UPDATE moderation_mail SET accepted_at=NULL, failures=0, claim_id=NULL,
                 next_attempt_at=now()
               WHERE kind='review-confirmation' AND review_id=$1
                 AND ((accepted_at IS NOT NULL
                       AND accepted_at < now() - make_interval(mins => $2))
                      OR (accepted_at IS NULL AND failures >= ${mailTries}))`,
              [existing.id, guestRepeatMinutes],
            );
          return decoy();
        }
        // Counted only now, when a row is about to be stored; the count is kept either way.
        const room = await countAttempt(
          client,
          "guest-review:everyone",
          guestReviewAttemptRules.everyone,
          options.now,
        );
        if (!room.allowed) return { sent: false, retryAfter: room.retryAfter, bound: "everyone" };
        const id = randomUUID();
        await client.query(
          `INSERT INTO business_review(id,business_id,guest_name,guest_email,rating,body,visit_date,version)
           VALUES($1,$2,$3,$4,$5,$6,$7::date,1)`,
          [id, businessId, review.name, review.email, review.rating, review.text, review.visitDate],
        );
        const uploadToken = randomBytes(32).toString("base64url");
        await client.query(
          `INSERT INTO business_review_guest_link(review_id,upload_hash,upload_expires_at)
           VALUES($1,$2,now()+make_interval(mins => $3))`,
          [id, reviewTokenHash(uploadToken), guestUploadMinutes],
        );
        await queueModerationMail(
          client,
          "review-confirmation",
          { email: review.email },
          { reviewId: id },
        );
        return { sent: true, uploadToken };
      });
    },

    /**
     * The guest's proof, with the upload token from the answer to the review; once. The picture
     * is read and decoded only for a token that still stands.
     */
    async proof(uploadToken: string, upload: () => Promise<Uint8Array>) {
      if (!token.test(uploadToken)) fail(403, "UPLOAD_EXPIRED");
      const reviewOf = async (client: PoolClient) => {
        const link = (
          await client.query<{ review_id: string }>(
            `SELECT review_id FROM business_review_guest_link
             WHERE upload_hash=$1 AND upload_expires_at > now() FOR UPDATE`,
            [reviewTokenHash(uploadToken)],
          )
        ).rows[0];
        if (!link) fail(403, "UPLOAD_EXPIRED");
        return link.review_id;
      };
      await transaction(pool, reviewOf);
      const image = await normalizedProof(await upload());
      return transaction(pool, async (client) => {
        const reviewId = await reviewOf(client);
        await storeProof(client, reviewId, image);
        await client.query(
          `UPDATE business_review_guest_link SET upload_hash=NULL, upload_expires_at=NULL
           WHERE review_id=$1`,
          [reviewId],
        );
        return { stored: true as const };
      });
    },

    /**
     * Publishes the review whose link was opened. An unknown, used or expired link is gone. The
     * link proves the address is hers, so she is told when she has already reviewed as a member.
     */
    async confirm(input: unknown, sender: string | null = null) {
      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        Object.keys(input).join() !== "token"
      )
        fail(400, "INVALID_REVIEW_INPUT");
      const value = (input as { token: unknown }).token;
      if (typeof value !== "string" || !token.test(value)) fail(410, "LINK_EXPIRED");
      if (sender && sender.length <= 64) {
        const retryAfter = await counted(
          `guest-review:confirm:${hmac(sender)}`,
          guestReviewAttemptRules.confirm,
        );
        if (retryAfter !== null) fail(429, "RATE_LIMITED");
      }
      return transaction(pool, async (client) => {
        const hash = reviewTokenHash(value);
        // Locked in the order of a member's save (owner, business, review): whichever of the two
        // comes second waits, and then sees the other's review.
        const target = (
          await client.query<{ business: string; owner: string }>(
            `SELECT b.id AS business, b.owner_user_id AS owner FROM business_review_guest_link l
             JOIN business_review r ON r.id=l.review_id JOIN directory_business b ON b.id=r.business_id
             WHERE l.token_hash=$1`,
            [hash],
          )
        ).rows[0];
        if (!target) fail(410, "LINK_EXPIRED");
        await client.query("SELECT 1 FROM auth_user WHERE id=$1 FOR KEY SHARE", [target.owner]);
        await client.query("SELECT 1 FROM directory_business WHERE id=$1 FOR SHARE", [
          target.business,
        ]);
        const link = (
          await client.query<{ review_id: string; business_id: string; guest_email: string }>(
            `SELECT l.review_id, r.business_id, r.guest_email FROM business_review_guest_link l
             JOIN business_review r ON r.id=l.review_id
             WHERE l.token_hash=$1 AND l.token_expires_at > now() AND r.guest_confirmed_at IS NULL
             FOR UPDATE OF l, r`,
            [hash],
          )
        ).rows[0];
        if (!link) fail(410, "LINK_EXPIRED");
        if (await memberReviewed(client, link.business_id, link.guest_email))
          fail(409, "REVIEW_EXISTS");
        await client.query(
          `UPDATE business_review SET guest_confirmed_at=now(), version=version+1, updated_at=now()
           WHERE id=$1`,
          [link.review_id],
        );
        await client.query("DELETE FROM business_review_guest_link WHERE review_id=$1", [
          link.review_id,
        ]);
        // Published now: the owner is told (migration 0077).
        await queueReviewNotice(client, link.review_id);
        return { confirmed: true as const, businessId: link.business_id };
      });
    },
  };
}
export type GuestReviews = ReturnType<typeof createGuestReviews>;

/**
 * Deletes guest reviews nobody confirmed within `unconfirmedGuestDays`: at most a hundred at a
 * time, in one short transaction. Run by the moderation mail worker.
 */
export async function deleteUnconfirmedGuestReviews(pool: Pool): Promise<number> {
  return transaction(pool, async (client: PoolClient) => {
    const stale = (
      await client.query<{ id: string }>(
        `SELECT id FROM business_review
         WHERE author_user_id IS NULL AND guest_confirmed_at IS NULL
           AND created_at < now() - make_interval(days => $1)
         ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED`,
        [unconfirmedGuestDays],
      )
    ).rows.map((row) => row.id);
    return deleteGuestReviews(client, stale);
  });
}
