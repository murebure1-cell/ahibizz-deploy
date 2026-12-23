"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { reportsPath } from "../../lib/admin-navigation";
import type { QueueItem } from "../../lib/moderation";
import type { ReviewReportItem } from "../../lib/reviews";
import { ModerationCase } from "../moderation/ModerationQueue";
import { ReviewCase } from "../reviews/ReviewReports";
import { panel } from "../ui/Panel";
import { useAdminShell } from "./AdminShell";
import { VerificationDialog } from "./ProfileVerification";

/** A reported review or a broken rule, opened in the queue; once decided, the next one opens. */
export function OpenedReport({
  report,
  operatorId,
}: {
  report: { kind: "reviews"; item: ReviewReportItem } | { kind: "moderation"; item: QueueItem };
  operatorId: string;
}) {
  const router = useRouter();
  function done() {
    router.replace(`${reportsPath}?status=spremljeno`);
    router.refresh();
  }
  return report.kind === "reviews" ? (
    <ReviewCase item={report.item} operatorId={operatorId} onDone={done} />
  ) : (
    <ModerationCase item={report.item} operatorId={operatorId} onDone={done} />
  );
}

/** "Verifikacija profila" for the one who asked: the decision closes the request on the server. */
export function VerifyProfile({ operatorId, id }: { operatorId: string; id: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button
        type="button"
        className={panel.main}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Verifikacija profila
      </button>
      {open && (
        <VerificationDialog
          actorId={operatorId}
          kind="person"
          id={id}
          close={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/** Counts the menu's numbers again when what waits here has changed; the address may not have. */
export function CountAgain({ waiting }: { waiting: string }) {
  const { refresh } = useAdminShell();
  const seen = useRef(waiting);
  useEffect(() => {
    if (seen.current === waiting) return;
    seen.current = waiting;
    refresh();
  }, [waiting, refresh]);
  return null;
}
