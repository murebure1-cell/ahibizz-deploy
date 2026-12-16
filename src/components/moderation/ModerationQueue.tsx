"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { adminSectionPath, reviewReportsPath } from "../../lib/admin-navigation";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  createModerationAdminApi,
  findingKinds,
  moderationRules,
  newWarningPath,
  type ModerationQueue as Queue,
  type QueueInspection,
  type QueueItem,
  type QueueReport,
  type QueueState,
} from "../../lib/moderation";
import { reviewReportReasons } from "../../lib/reviews";
import table from "../admin/admin-table.module.css";
import investor from "../admin/investor-applications.module.css";
import { useI18n } from "../i18n/LocaleProvider";
import { rowStyles, ScreenBar } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { moderationErrorText } from "./errors";
import styles from "./moderation.module.css";
import { SendInspector } from "./SendInspector";

const api = createModerationAdminApi();

const resolvedLabels = {
  warned: msg("Opomena data"),
  dismissed: msg("Odbačeno"),
  closed: msg("Zatvoreno bez opomene"),
  cancelled: msg("Otkazano"),
} as const;

/**
 * Screen 4 as drawn ("Nalazi i prijave"): the open reports, the inspectors sent and their
 * findings, or what was resolved. A report gets an inspector or is dismissed; a finding becomes a
 * warning or is closed; an inspector not yet back can be called off. The server decides every
 * step again; this screen only asks and shows the answer.
 */
export function ModerationQueue({ initial }: { initial: Queue }) {
  const { t, locale } = useI18n();
  const [state, setState] = useState<QueueState>(initial.state);
  const [page, setPage] = useState(initial.page);
  const [queue, setQueue] = useState<Queue | null>(initial);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState<QueueReport | null>(null);
  const [evidence, setEvidence] = useState<QueueInspection | null>(null);
  const operator = queue?.operatorId ?? initial.operatorId;
  const first = useRef(true);

  const load = useCallback(async (next: QueueState, nextPage: number) => {
    setLoading(true);
    try {
      setQueue(await api.queue(next, nextPage));
      setError("");
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void load(state, page);
  }, [load, state, page]);

  async function act(id: string, action: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(id);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(done);
      await load(state, page);
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(null);
    }
  }

  const date = (value: string) => localDate(value, locale);
  const items = queue?.items ?? [];
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="moderation-queue">
      <ScreenBar
        title={t("Nalazi i prijave")}
        backHref={adminSectionPath("rules")}
        backLabel={t("Prijave i pravila")}
      />
      <div className={styles.tabs}>
        <button
          type="button"
          aria-pressed={state === "open"}
          onClick={() => {
            setState("open");
            setPage(0);
          }}
        >
          {t("Otvoreni · {count}", { count: queue?.openCount ?? initial.openCount })}
        </button>
        <button
          type="button"
          aria-pressed={state === "resolved"}
          onClick={() => {
            setState("resolved");
            setPage(0);
          }}
        >
          {t("Riješeni")}
        </button>
      </div>
      {error && (
        <p className={investor.notice} data-bad="" role="alert">
          {t(error)}
        </p>
      )}
      {notice && (
        <p className={investor.notice} role="status">
          {t(notice)}
        </p>
      )}
      {/* As drawn on "Računar": one table, the case, what was found and the step at the end. */}
      <div className={`${styles.list} ${table.cards} ${table.inset}`} aria-busy={loading}>
        {items.length > 0 && (
          <div className={`${table.tr} ${table.th}`} aria-hidden="true">
            <span>{t("Nalog ili djelatnost")}</span>
            <span>{t("Nalaz")}</span>
            <span />
          </div>
        )}
        {items.map((item) => (
          <QueueCard
            key={`${item.type}-${item.id}`}
            item={item}
            date={date}
            busy={busy !== null || loading}
            onSend={() => setSending(item as QueueReport)}
            onEvidence={() => setEvidence(item as QueueInspection)}
            onDismiss={() =>
              void act(
                item.id,
                () => api.dismissReport(item.id, operator),
                msg("Prijava je odbačena."),
              )
            }
            onClose={() =>
              void act(
                item.id,
                () => api.closeInspection(item.id, operator),
                msg("Nalaz je zatvoren bez opomene."),
              )
            }
            onCancel={() =>
              void act(
                item.id,
                () => api.cancelInspection(item.id, operator),
                msg("Inspektor je opozvan. Prijava je ponovo otvorena."),
              )
            }
          />
        ))}
      </div>
      {queue && !items.length && !loading && (
        <p className={styles.empty}>
          {state === "open"
            ? t("Nema otvorenih prijava ni nalaza.")
            : t("Još ništa nije riješeno.")}
        </p>
      )}
      {(page > 0 || queue?.hasMore) && (
        <nav className={investor.pages} aria-label={t("Stranice")}>
          {page > 0 && (
            <button type="button" className={styles.button} onClick={() => setPage(page - 1)}>
              {t("Prethodna")}
            </button>
          )}
          {queue?.hasMore && (
            <button type="button" className={styles.button} onClick={() => setPage(page + 1)}>
              {t("Sljedeća")}
            </button>
          )}
        </nav>
      )}
      <p className={styles.note}>
        {t(
          "Prijavu šalje bilo ko, i gost. Na prijavu ide nenajavljena inspekcija; opomenu daje administracija na osnovu nalaza.",
        )}
      </p>
      <SendInspector
        target={
          sending && {
            businessTitle: sending.businessTitle,
            city: sending.city,
            rule: sending.rule,
            report: sending.details,
          }
        }
        onSend={(input) =>
          sending
            ? api.sendInspector(
                { businessId: sending.businessId, reportId: sending.id, ...input },
                operator,
              )
            : Promise.resolve()
        }
        onClose={() => setSending(null)}
        onSent={() => {
          setSending(null);
          setNotice(msg("Inspektor je poslan. Dobija zadatak emailom."));
          void load(state, page);
        }}
      />
      <Sheet
        open={evidence !== null}
        onClose={() => setEvidence(null)}
        title={t("Dokaz")}
        closeLabel={t("Zatvori")}
      >
        {evidence && <Evidence inspection={evidence} />}
      </Sheet>
    </main>
  );
}

function QueueCard({
  item,
  date,
  busy,
  onSend,
  onEvidence,
  onDismiss,
  onClose,
  onCancel,
}: {
  item: QueueItem;
  date: (value: string) => string;
  busy: boolean;
  onSend: () => void;
  onEvidence: () => void;
  onDismiss: () => void;
  onClose: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const resolved =
    item.status === "warned" ||
    item.status === "dismissed" ||
    item.status === "closed" ||
    item.status === "cancelled";
  const head = (
    <div className={styles.cardTop}>
      <h3 dir="auto">{item.businessTitle}</h3>
      {resolved && (
        <span className={styles.pill} data-kind={item.status === "warned" ? "bad" : "off"}>
          {t(resolvedLabels[item.status as keyof typeof resolvedLabels])}
        </span>
      )}
    </div>
  );
  // An owner's report of a review: read here, decided on the screen of reported reviews.
  if (item.type === "review-report")
    return (
      <article className={styles.card}>
        {head}
        <p>
          <b>{t(moderationRules[item.rule])}</b> · {t(reviewReportReasons[item.reason])} ·{" "}
          <bdi>{item.explanation}</bdi>
        </p>
        <p className={styles.meta}>
          {t("Prijava vlasnika djelatnosti · {date}", { date: date(item.createdAt) })}
          {item.city && (
            <>
              {" · "}
              <bdi>{item.city}</bdi>
            </>
          )}
        </p>
        <div className={styles.actions}>
          <Link className={styles.button} href={reviewReportsPath} prefetch={false}>
            {t("Pogledaj")}
          </Link>
        </div>
      </article>
    );
  if (item.type === "report")
    return (
      <article className={styles.card}>
        {head}
        <p>
          <b>{t(moderationRules[item.rule])}</b> · <bdi>{item.details}</bdi>
        </p>
        <p className={styles.meta}>
          {item.fromGuest
            ? t("Prijava gosta · {date}", { date: date(item.createdAt) })
            : t("Prijava člana · {date}", { date: date(item.createdAt) })}
          {item.reporterName && (
            <>
              {" · "}
              <bdi>{item.reporterName}</bdi>
            </>
          )}
          {item.city && (
            <>
              {" · "}
              <bdi>{item.city}</bdi>
            </>
          )}
        </p>
        {item.status === "open" && (
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              data-kind="main"
              disabled={busy}
              onClick={onSend}
            >
              {t("Pošalji inspektora")}
            </button>
            <button type="button" className={styles.button} disabled={busy} onClick={onDismiss}>
              {t("Odbaci")}
            </button>
          </div>
        )}
      </article>
    );
  return (
    <article className={styles.card}>
      {head}
      <p>
        <b>{t(moderationRules[item.rule])}</b> · <bdi>{item.brief}</bdi>
      </p>
      {item.finding && item.visitedOn ? (
        <>
          <p className={styles.meta}>
            {t("Nalaz inspektora · nenajavljena posjeta {date}", { date: date(item.visitedOn) })}
            {" · "}
            <bdi>{item.inspectorName}</bdi>
          </p>
          <span className={styles.pill} data-kind={item.finding === "confirmed" ? "bad" : "ok"}>
            {t(findingKinds[item.finding])}
          </span>
          {item.observed && <p dir="auto">{item.observed}</p>}
        </>
      ) : (
        <p className={styles.meta}>
          {item.status === "assigned"
            ? t("Inspektor poslan · čeka nalaz")
            : t("Inspektor poslan {date}", { date: date(item.assignedAt) })}
          {" · "}
          <bdi>{item.inspectorName}</bdi>
        </p>
      )}
      {item.status === "reported" && (
        <div className={styles.actions}>
          {item.images > 0 && (
            <button type="button" className={styles.button} onClick={onEvidence}>
              {t("Dokaz")}
            </button>
          )}
          {item.finding === "confirmed" && (
            <Link
              className={styles.button}
              data-kind="main"
              href={newWarningPath(item.businessId, { inspection: item.id })}
              prefetch={false}
            >
              {t("Opomena")}
            </Link>
          )}
          <button type="button" className={styles.button} disabled={busy} onClick={onClose}>
            {t("Odbaci")}
          </button>
        </div>
      )}
      {item.status === "assigned" && (
        <div className={styles.actions}>
          <button type="button" className={styles.button} disabled={busy} onClick={onCancel}>
            {t("Otkaži")}
          </button>
        </div>
      )}
      {resolved && item.images > 0 && (
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={onEvidence}>
            {t("Dokaz")}
          </button>
        </div>
      )}
    </article>
  );
}

/** The inspector's photos, for the administration only. A slot left empty is not shown. */
function Evidence({ inspection }: { inspection: QueueInspection }) {
  const { t } = useI18n();
  const [missing, setMissing] = useState<number[]>([]);
  const slots = [1, 2, 3, 4].filter((slot) => !missing.includes(slot));
  return (
    <div className={styles.gallery}>
      {slots.map((slot) => (
        // biome-ignore lint/performance/noImgElement: a private, uncached evidence photo
        <img
          key={slot}
          src={api.imagePath("inspection", inspection.id, slot)}
          alt={t("Fotografija {count}", { count: slot })}
          onError={() => setMissing((current) => [...current, slot])}
        />
      ))}
    </div>
  );
}
