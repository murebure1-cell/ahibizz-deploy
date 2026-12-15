import { openingState } from "../../lib/opening";
import { socialPostsOffered } from "../../lib/social-posts";
import { readAuthConfiguration } from "../auth/config";
import { createSmtpSender } from "../auth/mail";
import { getAuthDatabasePool } from "../auth/service";
import { billingConfiguration } from "../billing/config";
import { createDodoClient } from "../billing/dodo";
import { deliverNextBillingNotice } from "../billing/notice-mail";
import { billingSweep } from "../billing/sweep";
import { dueInboxEvents, processInboxEvent } from "../billing/webhook";
import { deliverNextNoticeMail } from "../notice-mail";
import { deliverNextSponsoredNotice } from "../promotions/notice-mail";
import { deleteUnconfirmedGuestReviews } from "../reviews/guest";
import { prepareDuePosts } from "../social-posts";
import { deliverNextModerationMail } from "./mail";

let started = false;
/**
 * Warnings, suspensions, inspection tasks and review mail, and the members' notices of migration
 * 0077 (src/server/notice-mail.ts): every 15 seconds, at most ten of each per tick. Each tick
 * also deletes guest reviews nobody confirmed within seven days.
 *
 * With billing switched on (src/server/billing/config.ts) a tick also processes up to ten due
 * events of the webhook inbox, sends up to ten due reminders about the end of Basic's free
 * year, and at most once in ten minutes runs the billing sweep. With
 * billing off neither is touched.
 */
export function startModerationMailWorker() {
  if (started) return;
  const config = readAuthConfiguration();
  const pool = config && getAuthDatabasePool();
  if (!config || !pool) return;
  started = true;
  const sender = createSmtpSender(config.smtp);
  let sweptAt = 0;
  let sweeping = false;
  let preparedAt = 0;
  const tick = async () => {
    const billing = billingConfiguration();
    if (billing) {
      try {
        for (const id of await dueInboxEvents(pool, billing, 10)) {
          try {
            await processInboxEvent(pool, billing, id);
          } catch {
            console.error("A billing event could not be processed.");
          }
        }
      } catch {
        console.error("Billing event inbox unavailable.");
      }
      try {
        for (let count = 0; count < 10; count++) {
          const result = await deliverNextBillingNotice(pool, billing, config.baseURL, sender);
          if (result === "idle") break;
          if (result === "failed") console.error("Membership reminder delivery failed.");
        }
      } catch {
        console.error("Membership reminder queue unavailable.");
      }
      try {
        for (let count = 0; count < 10; count++) {
          const result = await deliverNextSponsoredNotice(pool, config.baseURL, sender);
          if (result === "idle") break;
          if (result === "failed") console.error("Sponsored place mail delivery failed.");
        }
      } catch {
        console.error("Sponsored place mail queue unavailable.");
      }
      // The sweep talks to Dodo and may take long: it is started, never waited for, so mail
      // goes out on time. One at a time here; across processes its own advisory lock holds.
      if (!sweeping && Date.now() - sweptAt >= 600000) {
        sweptAt = Date.now();
        sweeping = true;
        void billingSweep(pool, billing, createDodoClient(billing))
          .catch(() => console.error("Billing sweep unavailable."))
          .finally(() => {
            sweeping = false;
          });
      }
    }
    // Posts for AhiBizz's networks (0087) are prepared on their day, so their owners are told
    // (0088) without opening Marketing first. Every ten minutes, and never while the app is closed.
    if (
      Date.now() - preparedAt >= 600000 &&
      !openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed
    ) {
      preparedAt = Date.now();
      try {
        if (socialPostsOffered) await prepareDuePosts(pool, new Date(), null);
      } catch {
        console.error("Social posts could not be prepared.");
      }
    }
    try {
      await deleteUnconfirmedGuestReviews(pool);
    } catch {
      console.error("Unconfirmed guest reviews could not be cleared.");
    }
    try {
      for (let count = 0; count < 10; count++) {
        const result = await deliverNextModerationMail(pool, config.baseURL, sender);
        if (result === "idle") break;
        if (result === "failed") console.error("Moderation email delivery failed.");
      }
    } catch {
      console.error("Moderation email queue unavailable.");
    }
    try {
      for (let count = 0; count < 10; count++) {
        const result = await deliverNextNoticeMail(pool, config.baseURL, sender);
        if (result === "idle") break;
        if (result === "failed") console.error("Notice email delivery failed.");
      }
    } catch {
      console.error("Notice email queue unavailable.");
    } finally {
      setTimeout(tick, 15000).unref();
    }
  };
  void tick();
}
