import type { Instrumentation } from "next";

export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { logUnavailable } = await import("./server/system-log");
    // One worker that cannot start never keeps the others, or the server, from starting.
    const start = (name: string, run: () => void) => {
      try {
        run();
      } catch (error) {
        logUnavailable(name, error);
      }
    };
    const { startSystemWatch } = await import("./server/system-watch");
    start("System watch", startSystemWatch);
    const { startApprovalEmailWorker, startApprovalReviewWorker } = await import(
      "./server/auth/approval-worker"
    );
    start("Account approval email worker", startApprovalEmailWorker);
    start("Approval review email worker", startApprovalReviewWorker);
    const { startModerationMailWorker } = await import("./server/moderation/mail-worker");
    start("Moderation email worker", startModerationMailWorker);
    const { startPushWorker } = await import("./server/push/worker");
    start("Push worker", startPushWorker);
    const { startReelExpiryWorker } = await import("./server/reels/expiry-worker");
    start("Reel expiry worker", startReelExpiryWorker);
  }
}

/** A page, a route or a server action that threw: Next answers with the error page and tells us. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { recordFault, unavailableCause } = await import("./server/system-log");
    const { placeOf } = await import("./lib/system-watch");
    recordFault("server", placeOf(context.routePath, true), unavailableCause(error));
  }
};
