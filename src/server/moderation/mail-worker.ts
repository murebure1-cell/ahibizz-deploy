import { readAuthConfiguration } from "../auth/config";
import { createSmtpSender } from "../auth/mail";
import { getAuthDatabasePool } from "../auth/service";
import { deleteUnconfirmedGuestReviews } from "../reviews/guest";
import { deliverNextModerationMail } from "./mail";

let started = false;
/**
 * Warnings, suspensions, inspection tasks and review mail: every 15 seconds, at most ten per
 * tick. Each tick also deletes guest reviews nobody confirmed within seven days.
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
    } finally {
      setTimeout(tick, 15000).unref();
    }
  };
  void tick();
}
