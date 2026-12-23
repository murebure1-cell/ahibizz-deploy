"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { adminBusinessPath, reportPath } from "../../lib/admin-navigation";
import { accountDate } from "../../lib/display-date";
import {
  createModerationAdminApi,
  findingKinds,
  moderationRules,
  newWarningPath,
  type ModerationQueue as Queue,
  type QueueInspection,
  type QueueItem,
} from "../../lib/moderation";
import { reviewComplaints } from "../../lib/reviews";
import { CaseHead, CaseWords, caseStyles } from "../admin/CaseCard";
import { CaseScreen } from "../admin/CaseScreen";
import { panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { moderationErrorText } from "./errors";
import { SendInspector } from "./SendInspector";

const api = createModerationAdminApi();

const resolvedLabels: Partial<Record<QueueItem["status"], string>> = {
  warned: "Data je opomena",
  dismissed: "Prijava je odbačena",
  closed: "Zatvoreno bez opomene",
  cancelled: "Inspekcija je otkazana",
};

/** Reports of broken rules, inspectors sent and their findings: the open ones, or the resolved. */
export function ModerationQueue({ initial }: { initial: Queue }) {
  return (
    <CaseScreen
      design="moderation-queue"
      initial={initial}
      read={api.queue}
      labels={{ open: "Otvoreni", resolved: "Riješeni" }}
      empty="Nema otvorenih prijava ni nalaza."
      note="Prijavu šalje bilo ko, i gost. Na prijavu ide nenajavljena inspekcija; opomenu daje administracija na osnovu nalaza."
    >
      {(item, operatorId, onDone) => (
        <ModerationCase key={item.id} item={item} operatorId={operatorId} onDone={onDone} />
      )}
    </CaseScreen>
  );
}

const caseNames: Record<QueueItem["type"], string> = {
  report: "Prijava",
  inspection: "Nalaz",
  "review-report": "Recenzija",
};
const line = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(" · ");
const about = (item: QueueItem) =>
  item.type === "report"
    ? line(
        item.fromGuest ? "Prijava gosta" : "Prijava člana",
        item.reporterName,
        accountDate(item.createdAt),
        item.city,
      )
    : item.type === "inspection"
      ? line(
          item.inspectorName,
          item.visitedOn
            ? `nenajavljena posjeta ${accountDate(item.visitedOn)}`
            : `zadatak od ${accountDate(item.assignedAt)}`,
          item.city,
        )
      : line("Prijava vlasnika", accountDate(item.createdAt), item.city);

/**
 * One report of a broken rule or one inspector's task. A report gets an inspector or is
 * dismissed; a finding becomes a warning or is closed; an inspector not yet back can be called
 * off. The server decides every step again.
 */
export function ModerationCase({
  item,
  operatorId,
  onDone,
}: {
  item: QueueItem;
  operatorId: string;
  onDone: (notice: string) => void;
}) {
  const [sheet, setSheet] = useState<"inspector" | "evidence" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const close = () => setSheet(null);
  const target = useMemo(
    () =>
      sheet === "inspector" && item.type === "report"
        ? {
            businessTitle: item.businessTitle,
            city: item.city,
            rule: item.rule,
            report: item.details,
          }
        : null,
    [sheet, item],
  );
  async function act(action: () => Promise<unknown>, notice: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      onDone(notice);
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  const waitsForInspector = item.type === "inspection" && item.status === "assigned";
  return (
    <article className={panel.card}>
      <CaseHead
        title={`${waitsForInspector ? "Inspektor je poslan" : caseNames[item.type]}: ${item.businessTitle}`}
        sub={about(item)}
        href={adminBusinessPath(item.businessId)}
        link="Otvori djelatnost"
      />
      <CaseWords
        title={
          item.type === "review-report" ? reviewComplaints[item.reason] : moderationRules[item.rule]
        }
      >
        {item.type === "report"
          ? item.details
          : item.type === "inspection"
            ? item.brief
            : item.explanation}
      </CaseWords>
      {item.type === "inspection" && item.finding && (
        <blockquote className={caseStyles.quote}>
          <p>{findingKinds[item.finding]}</p>
          {item.observed && <p dir="auto">{item.observed}</p>}
        </blockquote>
      )}
      {resolvedLabels[item.status] && <CaseWords title={resolvedLabels[item.status]} />}
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <Actions
        item={item}
        busy={busy}
        onSheet={setSheet}
        onDismiss={() =>
          void act(() => api.dismissReport(item.id, operatorId), "Prijava je odbačena.")
        }
        onClose={() =>
          void act(() => api.closeInspection(item.id, operatorId), "Nalaz je zatvoren bez opomene.")
        }
        onCancel={() =>
          void act(
            () => api.cancelInspection(item.id, operatorId),
            "Inspektor je opozvan. Prijava je ponovo otvorena.",
          )
        }
      />
      <SendInspector
        target={target}
        onSend={(input) =>
          api.sendInspector(
            { businessId: item.businessId, reportId: item.id, ...input },
            operatorId,
          )
        }
        onClose={close}
        onSent={() => {
          close();
          onDone("Inspektor je poslan. Zadatak stiže emailom.");
        }}
      />
      {item.type === "inspection" && (
        <Sheet open={sheet === "evidence"} onClose={close} title="Dokaz" closeLabel="Zatvori">
          {sheet === "evidence" && <Evidence inspection={item} />}
        </Sheet>
      )}
    </article>
  );
}

function Actions({
  item,
  busy,
  onSheet,
  onDismiss,
  onClose,
  onCancel,
}: {
  item: QueueItem;
  busy: boolean;
  onSheet: (sheet: "inspector" | "evidence") => void;
  onDismiss: () => void;
  onClose: () => void;
  onCancel: () => void;
}) {
  if (item.type === "review-report")
    return (
      <div className={caseStyles.actions}>
        <Link className={panel.quiet} href={reportPath(item.id)} prefetch={false}>
          Otvori prijavu
        </Link>
      </div>
    );
  if (item.type === "report")
    return item.status === "open" ? (
      <div className={caseStyles.actions}>
        <button
          type="button"
          className={panel.main}
          disabled={busy}
          onClick={() => onSheet("inspector")}
        >
          Pošalji inspektora
        </button>
        <button type="button" className={panel.quiet} disabled={busy} onClick={onDismiss}>
          Odbaci prijavu
        </button>
      </div>
    ) : null;
  if (item.status === "assigned")
    return (
      <div className={caseStyles.actions}>
        <button type="button" className={panel.quiet} disabled={busy} onClick={onCancel}>
          Opozovi inspektora
        </button>
      </div>
    );
  const waits = item.status === "reported";
  return waits || item.images > 0 ? (
    <div className={caseStyles.actions}>
      {waits && item.finding === "confirmed" && (
        <Link
          className={panel.main}
          href={newWarningPath(item.businessId, { inspection: item.id })}
          prefetch={false}
        >
          Daj opomenu
        </Link>
      )}
      {waits && (
        <button type="button" className={panel.quiet} disabled={busy} onClick={onClose}>
          Zatvori bez opomene
        </button>
      )}
      {item.images > 0 && (
        <button
          type="button"
          className={`${panel.quiet} ${caseStyles.end}`}
          onClick={() => onSheet("evidence")}
        >
          Dokaz
        </button>
      )}
    </div>
  ) : null;
}

/** The inspector's photos, for the administration only. A slot left empty is not shown. */
function Evidence({ inspection }: { inspection: QueueInspection }) {
  const [missing, setMissing] = useState<number[]>([]);
  return [1, 2, 3, 4]
    .filter((slot) => !missing.includes(slot))
    .map((slot) => (
      <figure key={slot} className={caseStyles.evidence}>
        {/* biome-ignore lint/performance/noImgElement: a private, uncached evidence photo */}
        <img
          src={api.imagePath("inspection", inspection.id, slot)}
          alt={`Fotografija ${slot}`}
          onError={() => setMissing((current) => [...current, slot])}
        />
      </figure>
    ));
}
