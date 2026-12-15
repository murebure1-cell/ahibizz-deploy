"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import {
  createInspectionApi,
  type FindingKind,
  findingKinds,
  moderationLimits,
  moderationPaths,
  moderationRules,
  type InspectionTask as Task,
} from "../../lib/moderation";
import investor from "../admin/investor-applications.module.css";
import { useI18n } from "../i18n/LocaleProvider";
import { rowStyles, ScreenBar } from "../ui/Rows";
import { moderationErrorText } from "./errors";
import styles from "./moderation.module.css";
import { PhotoPicker, type PickedPhoto } from "./PhotoPicker";

const api = createInspectionApi();

/** A day as YYYY-MM-DD in Sarajevo, where the visits are. */
function sarajevoDay(value: Date | string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      timeZone: "Europe/Sarajevo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * One task (screen 5, "Nenajavljena provjera"): what the administration asks, and the finding
 * the inspector sends after the visit: confirmed or all fine, what was seen, the day and up to
 * four photos. Photos are stored as soon as they are picked and can be removed until the finding
 * is sent; after that the task is only read.
 */
export function InspectionTask({
  task,
  accountId,
  badge,
}: {
  task: Task;
  accountId: string;
  badge: ReactNode;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [finding, setFinding] = useState<FindingKind | null>(task.finding);
  const [observed, setObserved] = useState(task.observed ?? "");
  const today = sarajevoDay(new Date());
  const assignedDay = sarajevoDay(task.assignedAt);
  const [visitedOn, setVisitedOn] = useState(task.visitedOn ?? today);
  const [stored, setStored] = useState<number[]>(task.images);
  const [uploaded, setUploaded] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(task.status !== "assigned");
  const open = task.status === "assigned" && !sent;
  const length = Array.from(observed.trim()).length;
  const ready =
    open &&
    finding !== null &&
    length >= moderationLimits.observed[0] &&
    length <= moderationLimits.observed[1] &&
    visitedOn >= assignedDay &&
    visitedOn <= today &&
    !busy;

  async function addPhoto(photo: PickedPhoto) {
    setBusy(true);
    setError("");
    try {
      await api.putImage(task.id, photo.slot, photo.file, accountId);
      setUploaded((current) => [...current, photo]);
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  async function removePhoto(slot: number) {
    setBusy(true);
    setError("");
    try {
      await api.deleteImage(task.id, slot, accountId);
      setStored((current) => current.filter((item) => item !== slot));
      setUploaded((current) => current.filter((photo) => photo.slot !== slot));
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (!ready || finding === null) return;
    setBusy(true);
    setError("");
    try {
      await api.finding(task.id, { finding, observed: observed.trim(), visitedOn }, accountId);
      setSent(true);
      router.refresh();
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="inspection-task">
      <ScreenBar
        title={t("Nenajavljena provjera")}
        backHref={moderationPaths.inspection}
        backLabel={t("Inspekcija")}
      />
      {badge}
      <section className={styles.task} aria-labelledby="task-head">
        <h2 id="task-head">{t("Zadatak od administracije")}</h2>
        <strong dir="auto">
          {task.businessTitle}
          {task.city && (
            <>
              {", "}
              <bdi>{task.city}</bdi>
            </>
          )}
        </strong>
        {task.addressLine && <p dir="auto">{task.addressLine}</p>}
        <p>
          <b>{t(moderationRules[task.rule])}.</b> <bdi>{task.brief}</bdi>
        </p>
        <p>{t("Ne najavljuj posjetu.")}</p>
      </section>
      {sent && (
        <p className={investor.notice} role="status">
          {t("Nalaz je poslan administraciji.")}
        </p>
      )}
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <fieldset className={styles.field} disabled={!open}>
          <legend>{t("Nalaz")}</legend>
          <div className={styles.chips}>
            {(Object.keys(findingKinds) as FindingKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={finding === kind}
                onClick={() => setFinding(kind)}
              >
                {t(findingKinds[kind])}
              </button>
            ))}
          </div>
        </fieldset>
        <div className={styles.field}>
          <label htmlFor="inspection-observed">{t("Šta je zatečeno")}</label>
          <textarea
            id="inspection-observed"
            rows={4}
            readOnly={!open}
            maxLength={moderationLimits.observed[1]}
            value={observed}
            onChange={(event) => setObserved(event.target.value)}
          />
          {open && <small>{t("Najmanje 10 znakova.")}</small>}
        </div>
        <div className={styles.field}>
          <label htmlFor="inspection-day">{t("Datum posjete")}</label>
          <input
            id="inspection-day"
            type="date"
            readOnly={!open}
            min={assignedDay}
            max={today}
            value={visitedOn}
            onChange={(event) => setVisitedOn(event.target.value)}
          />
        </div>
        <div className={styles.field}>
          <span className={styles.label}>{t("Dokaz")}</span>
          <PhotoPicker
            stored={stored.filter((slot) => !uploaded.some((photo) => photo.slot === slot))}
            picked={uploaded}
            disabled={!open || busy}
            onPick={open ? (photo) => void addPhoto(photo) : undefined}
            onRemove={open ? (slot) => void removePhoto(slot) : undefined}
            onRefused={() => setError(msg("Fotografija mora biti JPEG, PNG ili WebP do 4 MB."))}
          />
          <small>{t("Fotografija, račun ili zapis posjete. Vidi ga samo administracija.")}</small>
        </div>
        {error && (
          <p className={styles.alert} role="alert">
            {t(error)}
          </p>
        )}
        {open && (
          <button
            type="submit"
            className={`${styles.button} ${styles.wide}`}
            data-kind="main"
            disabled={!ready}
          >
            {busy ? t("Šaljem…") : t("Pošalji nalaz")}
          </button>
        )}
      </form>
    </main>
  );
}
