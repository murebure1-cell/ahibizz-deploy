import { getAuthDatabasePool } from "../auth/service";
import { runBadgesDaily } from "../badges/daily";
import { remindOfAppointments } from "../booking/reminder-worker";
import { getDatabase } from "../db";
import { announceOffers } from "../offers/notify";
import { purgeOfferRedemptions } from "../offers/service";
import { expireReels } from "./service";

const runtime = globalThis as typeof globalThis & {
  __ahiReelExpiry?: ReturnType<typeof setInterval>;
};

/**
 * Runs inside the server process, so Reels expire and their media is deleted on time whether or not
 * anyone opens the app. Public reads also hide a Reel after 24 hours, so a late sweep never shows it.
 */
export function startReelExpiryWorker(intervalMs = 60_000) {
  if (runtime.__ahiReelExpiry || process.env.NEXT_PHASE === "phase-production-build") return;
  const database = getDatabase();
  if (!database.configured()) return;
  let running = false;
  const sweep = async () => {
    if (running) return;
    running = true;
    try {
      // Drain a backlog in bounded batches, then wait for the next interval.
      for (let round = 0; round < 10; round++) {
        const result = await expireReels(database);
        if (result.expired < 200 && result.abandoned < 200) break;
      }
      // Offer uses are kept 90 days after the offer's last day (docs/RAST.md, privacy).
      await purgeOfferRedemptions(database);
      // New offers go to the people who follow the business or live in its city (0103).
      await announceOffers(database);
    } catch {
      console.error("Reel expiry sweep unavailable.");
    }
    try {
      // Business badges are counted once a day, after 03:00 in Sarajevo (0114); it needs a
      // transaction of its own, so it takes the pool and not the one-statement facade.
      const pool = getAuthDatabasePool();
      if (pool) await runBadgesDaily(pool);
    } catch {
      console.error("Daily badge count unavailable.");
    }
    try {
      // "Podsjetnik": the evening before a confirmed appointment (0119).
      const pool = getAuthDatabasePool();
      if (pool) await remindOfAppointments(pool);
    } catch {
      console.error("Appointment reminders unavailable.");
    } finally {
      running = false;
    }
  };
  runtime.__ahiReelExpiry = setInterval(sweep, intervalMs);
  runtime.__ahiReelExpiry.unref();
  void sweep();
}
