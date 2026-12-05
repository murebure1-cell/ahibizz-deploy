import { readAuthConfiguration } from "../auth/config";
import { createSmtpSender } from "../auth/mail";
import { getAuthDatabasePool } from "../auth/service";
import { deliverNextNoticeMail } from "../notice-mail";
import { deleteUnconfirmedGuestReviews } from "../reviews/guest";
import { deliverNextModerationMail } from "./mail";

let started = false;
/**
 * Warnings, suspensions, inspection tasks and review mail, and the members' notices of migration
 * 0077 (src/server/notice-mail.ts): every 15 seconds, at most ten of each per tick. Each tick
 * also deletes guest reviews nobody confirmed within seven days.
 */
export function startModerationMailWorker() {
  if (started) return;
  const config = readAuthConfiguration();
  const pool = config && getAuthDatabasePool();
  if (!config || !pool) return;
  started = true;
  const sender = createSmtpSender(config.smtp);
  const tick = async () => {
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
