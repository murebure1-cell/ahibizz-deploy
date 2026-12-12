"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { localDate } from "../../lib/display-date";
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
import { AdminScreen, Chip, Facts, Note, State } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { useI18n } from "../i18n/LocaleProvider";
import { moderationErrorText } from "./errors";
import styles from "./inspection.module.css";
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
 * One task (prototype v5 "inspekcija/zadatak", "Nenajavljena provjera"): what the administration
 * asks on the start side, and beside it the finding the inspector sends after the visit:
 * confirmed or all fine, what was seen, the day and up to four photos. Photos are stored as soon as they are picked and can be removed until the finding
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
  const { t, locale } = useI18n();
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

  const place = [task.addressLine, task.city].filter(Boolean).join(", ");
  const requestFacts: [ReactNode, ReactNode][] = [
    [t("Pravilo"), t(moderationRules[task.rule])],
    [t("Dodijeljeno"), localDate(task.assignedAt, locale)],
  ];
  if (place) requestFacts.unshift([t("Adresa"), <bdi key="a">{place}</bdi>]);
  const photos = (
    <div className={kit.field}>
      <span className={kit.fieldLabel}>{t("Dokaz")}</span>
      <PhotoPicker
        stored={stored.filter((slot) => !uploaded.some((photo) => photo.slot === slot))}
        picked={uploaded}
        disabled={!open || busy}
        onPick={open ? (photo) => void addPhoto(photo) : undefined}
        onRemove={open ? (slot) => void removePhoto(slot) : undefined}
        onRefused={() => setError(msg("Fotografija mora biti JPEG, PNG ili WebP do 4 MB."))}
      />
      <small className={styles.hint}>
        {t("Fotografija, račun ili zapis posjete. Vidi ga samo administracija.")}
      </small>
    </div>
  );
  return (
    <AdminScreen
      title={task.businessTitle}
      description={place ? <span dir="auto">{place}</span> : undefined}
      backHref={moderationPaths.inspection}
      backLabel={t("Nazad na zadatke")}
      design="inspection-task"
      detail
    >
      {badge}
      {open && (
        <Note tone="wait" icon="warning">
          <b>{t("Nenajavljena provjera")}</b>
          <br />
          {t("Ne najavljuj posjetu.")}
        </Note>
      )}
      {sent && (
        <Note tone="ok" icon="check" role="status">
          {t("Nalaz je poslan administraciji.")}
        </Note>
      )}
      <div className={styles.columns}>
        <section className={styles.panel} aria-labelledby="task-head">
          <h2 id="task-head">{t("Zadatak od administracije")}</h2>
          <p className={kit.quote} dir="auto">
            {task.brief}
          </p>
          <Facts rows={requestFacts} />
        </section>

        <section className={styles.panel} aria-labelledby="nalaz-naslov">
          <h2 id="nalaz-naslov">{t("Nalaz")}</h2>
          {open ? (
            <form
              className={kit.form}
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <fieldset className={styles.choice}>
                <legend>{t("Šta je nalaz")}</legend>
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
              </fieldset>
              <label className={kit.field} htmlFor="inspection-observed">
                <span className={kit.fieldLabel}>{t("Šta si vidio")}</span>
                <textarea
                  id="inspection-observed"
                  className={`${kit.input} ${styles.textarea}`}
                  rows={5}
                  maxLength={moderationLimits.observed[1]}
                  value={observed}
                  onChange={(event) => setObserved(event.target.value)}
                />
                <small className={styles.hint}>
                  {t("Opiši šta si vidio, bez procjena. Najmanje 10 znakova.")}
                </small>
              </label>
              <label className={`${kit.field} ${styles.date}`} htmlFor="inspection-day">
                <span className={kit.fieldLabel}>{t("Datum posjete")}</span>
                <input
                  id="inspection-day"
                  className={kit.input}
                  type="date"
                  min={assignedDay}
                  max={today}
                  value={visitedOn}
                  onChange={(event) => setVisitedOn(event.target.value)}
                />
              </label>
              {photos}
              {error && (
                <Note tone="error" icon="warning" role="alert">
                  {t(error)}
                </Note>
              )}
              <button
                type="submit"
                className={`button button-ink ${styles.send}`}
                disabled={!ready}
              >
                {busy ? t("Šaljem…") : t("Pošalji nalaz")}
              </button>
            </form>
          ) : (
            <>
              <Facts
                rows={[
                  [
                    t("Nalaz"),
                    finding ? (
                      <Chip key="n" tone={finding === "confirmed" ? "error" : "ok"}>
                        {t(findingKinds[finding])}
                      </Chip>
                    ) : (
                      "—"
                    ),
                  ],
                  [t("Datum posjete"), visitedOn ? localDate(visitedOn, locale) : "—"],
                  [
                    t("Stanje"),
                    <State key="s" tone="ok">
                      {t("Nalaz poslan")}
                    </State>,
                  ],
                ]}
              />
              {observed && (
                <div className={kit.field}>
                  <span className={kit.fieldLabel}>{t("Šta si vidio")}</span>
                  <p className={`${kit.quote} ${styles.observed}`} dir="auto">
                    {observed}
                  </p>
                </div>
              )}
              {photos}
              {error && (
                <Note tone="error" icon="warning" role="alert">
                  {t(error)}
                </Note>
              )}
              <p className={kit.quiet}>
                {t("Poslan nalaz se ne mijenja. Odluku o opomeni donosi administracija.")}
              </p>
            </>
          )}
        </section>
      </div>
    </AdminScreen>
  );
}
