"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { reviewReportsPath } from "../../lib/admin-navigation";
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
import {
  AdminScreen,
  AdminTable,
  Avatar,
  Empty,
  ErrorBox,
  Facts,
  kit,
  Note,
  Pills,
  SidePanel,
  State,
  useAgo,
  Who,
} from "../admin/AdminKit";
import { ConfirmButton } from "../ConfirmButton";
import { useI18n } from "../i18n/LocaleProvider";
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
  const ago = useAgo();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  const items = queue?.items ?? [];
  const keyOf = (item: QueueItem) => `${item.type}-${item.id}`;
  const [openKey, setOpenKey] = useState<string | null>(null);
  const openIndex = openKey ? items.findIndex((item) => keyOf(item) === openKey) : -1;
  const opened = openIndex >= 0 ? items[openIndex] : undefined;
  const [shown, setShown] = useState<QueueItem | undefined>(opened);
  useEffect(() => {
    if (opened) setShown(opened);
  }, [opened]);
  const card = opened ?? shown;
  const disabled = busy !== null || loading;
  const handlers = (item: QueueItem) => ({
    onSend: () => setSending(item as QueueReport),
    onEvidence: () => setEvidence(item as QueueInspection),
    onDismiss: () =>
      void act(item.id, () => api.dismissReport(item.id, operator), msg("Prijava je odbačena.")),
    onClose: () =>
      void act(
        item.id,
        () => api.closeInspection(item.id, operator),
        msg("Nalaz je zatvoren bez opomene."),
      ),
    onCancel: () =>
      void act(
        item.id,
        () => api.cancelInspection(item.id, operator),
        msg("Inspektor je opozvan. Prijava je ponovo otvorena."),
      ),
  });
  return (
    <AdminScreen
      title={t("Nalazi i prijave")}
      backHref="/administracija"
      backLabel={t("Nazad")}
      design="moderation-queue"
    >
      <div className={kit.toolbar}>
        <Pills
          label={t("Stanje prijava")}
          row
          value={state}
          onChange={(next) => {
            setState(next);
            setPage(0);
            setOpenKey(null);
          }}
          items={[
            {
              id: "open",
              label: t("Otvoreni"),
              count: queue?.openCount ?? initial.openCount,
            },
            { id: "resolved", label: t("Riješeni") },
          ]}
        />
        <span className={kit.quiet}>{t("Inspektor ne vidi ko je poslao prijavu.")}</span>
      </div>
      {error && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Note tone="error" icon="warning" role="alert">
            {t(error)}
          </Note>
        </div>
      )}
      {notice && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Note tone="ok" icon="check" role="status">
            {t(notice)}
          </Note>
        </div>
      )}
      {!queue ? (
        <ErrorBox onRetry={() => void load(state, page)} />
      ) : !items.length && !loading ? (
        <Empty
          icon={state === "open" ? "check" : "clock"}
          title={
            state === "open"
              ? t("Nema otvorenih prijava ni nalaza.")
              : t("Još ništa nije riješeno.")
          }
          text={t(
            "Prijavu šalje bilo ko, i gost. Na prijavu ide nenajavljena inspekcija; opomenu daje administracija na osnovu nalaza.",
          )}
        />
      ) : (
        <AdminTable
          label={t("Nalazi i prijave")}
          busy={loading}
          selected={openKey}
          onOpen={setOpenKey}
          columns={[
            { label: t("Djelatnost") },
            { label: t("Vrsta") },
            { label: t("Pravilo") },
            { label: t("Poslano") },
            { label: t("Radnje"), hidden: true },
          ]}
          rows={items.map((item) => ({
            key: keyOf(item),
            name: item.businessTitle,
            first: (
              <Who
                name={item.businessTitle}
                sub={item.city ?? undefined}
                onOpen={() => setOpenKey(keyOf(item))}
              />
            ),
            cells: [
              [<KindText key="k" item={item} />, t("Vrsta")],
              [t(moderationRules[item.rule]), t("Pravilo")],
              [
                <span key="p" className={kit.quiet}>
                  {now ? ago(sentAt(item), now) : date(sentAt(item))}
                </span>,
                t("Poslano"),
              ],
            ],
            actions: <ItemActions item={item} busy={disabled} size="small" {...handlers(item)} />,
          }))}
        />
      )}
      {(page > 0 || queue?.hasMore) && (
        <nav className={kit.pager} aria-label={t("Stranice")}>
          {page > 0 && (
            <button type="button" className="button button-small" onClick={() => setPage(page - 1)}>
              {t("Prethodna")}
            </button>
          )}
          {queue?.hasMore && (
            <button type="button" className="button button-small" onClick={() => setPage(page + 1)}>
              {t("Sljedeća")}
            </button>
          )}
        </nav>
      )}
      <SidePanel
        open={opened !== undefined}
        label={
          opened
            ? t("{label}, {i} od {n}", {
                label: state === "open" ? t("Otvoreni") : t("Riješeni"),
                i: openIndex + 1,
                n: items.length,
              })
            : null
        }
        onClose={() => setOpenKey(null)}
        onPrevious={
          openIndex > 0 ? () => setOpenKey(keyOf(items[openIndex - 1] as QueueItem)) : null
        }
        onNext={
          openIndex >= 0 && openIndex < items.length - 1
            ? () => setOpenKey(keyOf(items[openIndex + 1] as QueueItem))
            : null
        }
        footer={
          card ? <ItemActions item={card} busy={disabled} size="large" {...handlers(card)} /> : null
        }
      >
        {card && <ItemDetail key={keyOf(card)} item={card} date={date} />}
      </SidePanel>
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
    </AdminScreen>
  );
}

const resolvedStatuses = ["warned", "dismissed", "closed", "cancelled"] as const;
function isResolved(item: QueueItem): item is QueueItem & {
  status: (typeof resolvedStatuses)[number];
} {
  return (resolvedStatuses as readonly string[]).includes(item.status);
}
function sentAt(item: QueueItem) {
  return item.type === "inspection" ? (item.reportedAt ?? item.assignedAt) : item.createdAt;
}

/** What the row is: whose report, or where the inspector stands; a resolved one says how. */
function KindText({ item }: { item: QueueItem }) {
  const { t } = useI18n();
  const kind =
    item.type === "review-report"
      ? t("Prijava vlasnika djelatnosti")
      : item.type === "report"
        ? item.fromGuest
          ? t("Prijava gosta")
          : t("Prijava člana")
        : item.finding
          ? t("Nalaz inspektora")
          : t("Inspektor poslan, čeka nalaz");
  if (!isResolved(item)) return <>{kind}</>;
  return (
    <span className={kit.whoText}>
      <b>{kind}</b>
      <span>
        <State tone={item.status === "warned" ? "error" : undefined}>
          {t(resolvedLabels[item.status])}
        </State>
      </span>
    </span>
  );
}

/** The decisions a row allows, the same in the row and at the foot of the panel. */
function ItemActions({
  item,
  busy,
  size,
  onSend,
  onEvidence,
  onDismiss,
  onClose,
  onCancel,
}: {
  item: QueueItem;
  busy: boolean;
  size: "small" | "large";
  onSend: () => void;
  onEvidence: () => void;
  onDismiss: () => void;
  onClose: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const small = size === "small" ? " button-small" : "";
  if (item.type === "review-report")
    return (
      <Link className={`button${small}`} href={reviewReportsPath} prefetch={false}>
        {t("Pogledaj")}
      </Link>
    );
  if (item.type === "report")
    return item.status === "open" ? (
      <>
        <button
          type="button"
          className={`button button-ink${small}`}
          disabled={busy}
          onClick={onSend}
        >
          {t("Pošalji inspektora")}
        </button>
        <ConfirmButton
          className={`button${small}`}
          disabled={busy}
          title={t("Odbaciti prijavu za {naziv}?", { naziv: item.businessTitle })}
          description={t("Prijava se zatvara bez provjere i bez opomene.")}
          confirmLabel={t("Odbaci prijavu")}
          onConfirm={onDismiss}
        >
          {t("Odbaci")}
        </ConfirmButton>
      </>
    ) : null;
  return (
    <>
      {item.images > 0 && (item.status === "reported" || isResolved(item)) && (
        <button type="button" className={`button${small}`} onClick={onEvidence}>
          {t("Dokaz")}
        </button>
      )}
      {item.status === "reported" && item.finding === "confirmed" && (
        <Link
          className={`button button-primary${small}`}
          href={newWarningPath(item.businessId, { inspection: item.id })}
          prefetch={false}
        >
          {t("Opomena")}
        </Link>
      )}
      {item.status === "reported" && (
        <ConfirmButton
          className={`button${small}`}
          disabled={busy}
          title={t("Zatvoriti nalaz bez opomene?")}
          description={t("Nalaz ostaje sačuvan, a djelatnost ne dobija opomenu.")}
          confirmLabel={t("Zatvori nalaz")}
          onConfirm={onClose}
        >
          {t("Zatvori bez opomene")}
        </ConfirmButton>
      )}
      {item.status === "assigned" && (
        <ConfirmButton
          className={`button${small} ${kit.dangerOutline}`}
          disabled={busy}
          title={t("Otkazati zadatak inspektoru?")}
          description={t("Inspektor je opozvan i prijava se ponovo otvara.")}
          confirmLabel={t("Otkaži zadatak")}
          onConfirm={onCancel}
        >
          {t("Otkaži")}
        </ConfirmButton>
      )}
    </>
  );
}

/** One report or finding in the side panel: what was reported, by whom and what was found. */
function ItemDetail({ item, date }: { item: QueueItem; date: (value: string) => string }) {
  const { t } = useI18n();
  const text =
    item.type === "review-report"
      ? item.explanation
      : item.type === "report"
        ? item.details
        : item.brief;
  return (
    <div>
      <div className={`${kit.who} ${kit.person}`}>
        <Avatar name={item.businessTitle} size={64} />
        <div className={kit.whoText}>
          {isResolved(item) ? (
            <State tone={item.status === "warned" ? "error" : undefined}>
              {t(resolvedLabels[item.status])}
            </State>
          ) : (
            <State tone="wait">{t(moderationRules[item.rule])}</State>
          )}
          <h2>
            <bdi>{item.businessTitle}</bdi>
          </h2>
          {item.city && (
            <p className={kit.panelSub}>
              <bdi>{item.city}</bdi>
            </p>
          )}
        </div>
      </div>
      <div className={kit.panelBlock}>
        <Facts
          rows={[
            [t("Vrsta"), <KindText key="k" item={item} />],
            [t("Pravilo"), t(moderationRules[item.rule])],
            ...(item.type === "review-report"
              ? ([[t("Razlog"), t(reviewReportReasons[item.reason])]] as [string, ReactNode][])
              : []),
            ...(item.type === "report" && item.reporterName
              ? ([[t("Prijavio"), <bdi key="r">{item.reporterName}</bdi>]] as [string, ReactNode][])
              : []),
            ...(item.type === "inspection"
              ? ([
                  [t("Inspektor"), <bdi key="i">{item.inspectorName}</bdi>],
                  [t("Poslan"), date(item.assignedAt)],
                  ...(item.visitedOn ? [[t("Posjeta"), date(item.visitedOn)]] : []),
                  ...(item.finding
                    ? [
                        [
                          t("Nalaz"),
                          <State key="f" tone={item.finding === "confirmed" ? "error" : "ok"}>
                            {t(findingKinds[item.finding])}
                          </State>,
                        ],
                      ]
                    : []),
                ] as [string, ReactNode][])
              : [[t("Poslano"), date(item.createdAt)] as [string, ReactNode]]),
          ]}
        />
      </div>
      {text && (
        <div className={kit.panelBlock}>
          <h3>{item.type === "inspection" ? t("Zadatak inspektora") : t("Šta je prijavljeno")}</h3>
          <p className={kit.quote} dir="auto">
            {text}
          </p>
        </div>
      )}
      {item.type === "inspection" && item.observed && (
        <div className={kit.panelBlock}>
          <h3>{t("Šta je inspektor vidio")}</h3>
          <p className={kit.quote} dir="auto">
            {item.observed}
          </p>
        </div>
      )}
      {item.type === "report" && (
        <div className={kit.panelBlock}>
          <Note>{t("Inspektor ne vidi ko je poslao prijavu.")}</Note>
        </div>
      )}
      <p className={kit.keysHint}>
        {t("Esc zatvara, a strelice lijevo i desno prelaze na prethodnu i sljedeću.")}
      </p>
    </div>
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
