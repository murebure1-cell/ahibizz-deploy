import { runJob, runMailQueue } from "../system-log";
import { deliverNextApprovalEmail } from "./approval-email";
import { deliverApprovalReviews } from "./approval-review";
import { readAuthConfiguration } from "./config";
import { createSmtpSender } from "./mail";
import { getAuthDatabasePool } from "./service";

let started = false;
export function startApprovalEmailWorker() {
  if (started) return;
  const config = readAuthConfiguration();
  const pool = config && getAuthDatabasePool();
  if (!config || !pool) return;
  started = true;
  const sender = createSmtpSender(config.smtp);
  const tick = async () => {
    await runMailQueue("approval-mail", () =>
      deliverNextApprovalEmail(pool, config.baseURL, sender),
    );
    setTimeout(tick, 15000).unref();
  };
  void tick();
}

let reviewStarted = false;
/**
 * The note to the administration that accounts wait for approval (approval-review.ts). It looks
 * once a minute; the ten-minute spacing and what was already named stand in the database.
 */
export function startApprovalReviewWorker() {
  if (reviewStarted) return;
  const config = readAuthConfiguration();
  const pool = config && getAuthDatabasePool();
  if (!config || !pool) return;
  reviewStarted = true;
  const sender = createSmtpSender(config.smtp);
  const tick = async () => {
    await runJob("approval-review", () => deliverApprovalReviews(pool, config.baseURL, sender));
    setTimeout(tick, 60_000).unref();
  };
  void tick();
}
