export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { startApprovalEmailWorker, startApprovalReviewWorker } = await import(
      "./server/auth/approval-worker"
    );
    try {
      startApprovalEmailWorker();
    } catch {
      console.error("Account approval email worker could not start.");
    }
    try {
      startApprovalReviewWorker();
    } catch {
      console.error("Approval review email worker could not start.");
    }
    const { startModerationMailWorker } = await import("./server/moderation/mail-worker");
    try {
      startModerationMailWorker();
    } catch {
      console.error("Moderation email worker could not start.");
    }
    const { startPushWorker } = await import("./server/push/worker");
    try {
      startPushWorker();
    } catch {
      console.error("Push worker could not start.");
    }
    const { startReelExpiryWorker } = await import("./server/reels/expiry-worker");
    try {
      startReelExpiryWorker();
    } catch {
      console.error("Reel expiry worker could not start.");
    }
  }
}
