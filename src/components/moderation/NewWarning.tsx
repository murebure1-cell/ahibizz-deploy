"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  accountWarningsPath,
  createModerationAdminApi,
  ModerationClientError,
  type ModerationRule,
  moderationLimits,
  moderationPaths,
  moderationRuleIds,
  moderationRules,
  type WarningDraft,
  type WarningResult,
  warningLimit,
  warningSources,
} from "../../lib/moderation";
import investor from "../admin/investor-applications.module.css";
import { useI18n } from "../i18n/LocaleProvider";
import { rowStyles, ScreenBar } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { idempotencyKey, moderationErrorText } from "./errors";
import styles from "./moderation.module.css";
import { PhotoPicker, type PickedPhoto } from "./PhotoPicker";

const api = createModerationAdminApi();

/**
 * Screens 2 and 3 ("Nova opomena", "Treća opomena"): the business with its count, the rule, what
 * was found (from the inspector's finding when the warning follows one), evidence photos and who
 * found it. The third warning is confirmed in a sheet first, because it suspends the business.
 * Photos are sent after the warning exists, since a warning is never changed afterwards.
 */
export function NewWarning({ draft }: { draft: WarningDraft }) {
  const { t, locale } = useI18n();
  const { business, inspection } = draft;
  const fromInspection =
    inspection?.status === "reported" && inspection.finding === "confirmed" ? inspection : null;
  const report = draft.report?.status === "open" ? draft.report : null;
  const [rule, setRule] = useState<ModerationRule | null>(
    fromInspection?.rule ?? report?.rule ?? null,
  );
  const [finding, setFinding] = useState(fromInspection?.observed ?? "");
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<WarningResult | null>(null);
  const [photosFailed, setPhotosFailed] = useState(0);
  const key = useRef(idempotencyKey());
  const length = Array.from(finding.trim()).length;
  const ready =
    rule !== null &&
    length >= moderationLimits.finding[0] &&
    length <= moderationLimits.finding[1] &&
    !busy;
  const third = business.count + 1 === warningLimit;
  const back = accountWarningsPath(business.ownerId);

  async function give(confirmSuspension: boolean) {
    if (!ready || rule === null) return;
    setBusy(true);
    setError("");
    try {
      const given = await api.warn(
        {
          businessId: business.id,
          rule,
          finding: finding.trim(),
          source: fromInspection ? "inspector" : "administration",
          ...(fromInspection ? { inspectionId: fromInspection.id } : {}),
          ...(report && !fromInspection ? { reportId: report.id } : {}),
          ...(confirmSuspension ? { confirmSuspension: true } : {}),
          idempotencyKey: key.current,
        },
        draft.operatorId,
      );
      setConfirming(false);
      let failed = 0;
      for (const photo of photos) {
        try {
          await api.warningImage(given.id, photo.slot, photo.file, draft.operatorId);
        } catch {
          failed += 1;
        }
      }
      setPhotosFailed(failed);
      setResult(given);
    } catch (failure) {
      if (
        failure instanceof ModerationClientError &&
        failure.code === "SUSPENSION_CONFIRMATION_REQUIRED"
      )
        setConfirming(true);
      else {
        setConfirming(false);
        setError(moderationErrorText(failure));
      }
    } finally {
      setBusy(false);
    }
  }

  // Opened from a finding in the queue it returns there; otherwise from the account's warnings.
  const bar = draft.inspection ? (
    <ScreenBar
      title={t("Nova opomena")}
      backHref={moderationPaths.queue}
      backLabel={t("Nalazi i prijave")}
    />
  ) : (
    <ScreenBar title={t("Nova opomena")} backHref={back} backLabel={t("Nalog")} />
  );
  if (result)
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="new-warning">
        {bar}
        <p className={investor.notice} role="status">
          {result.suspended
            ? t("Treća opomena je data i djelatnost je suspendovana. Vlasnik dobija email.")
            : t("Opomena {count} od 3 je data. Vlasnik dobija email.", {
                count: result.sequence,
              })}
        </p>
        {photosFailed > 0 && (
          <p className={investor.notice} data-bad="" role="alert">
            {t("Neke fotografije nisu dodane. Dokaz se dodaje najkasnije 24 sata nakon opomene.")}
          </p>
        )}
        <div className={styles.form}>
          <Link className={`${styles.button} ${styles.wide}`} data-kind="main" href={back}>
            {t("Opomene po djelatnostima")}
          </Link>
          <Link className={`${styles.button} ${styles.wide}`} href={moderationPaths.queue}>
            {t("Nalazi i prijave")}
          </Link>
        </div>
      </main>
    );
  if (business.suspended || (inspection && !fromInspection))
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="new-warning">
        {bar}
        <p className={investor.notice} data-bad="" role="alert">
          {business.suspended
            ? t("Djelatnost je suspendovana. Nova opomena nije moguća.")
            : t("Ovaj nalaz više ne čeka opomenu.")}
        </p>
      </main>
    );
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="new-warning">
      {bar}
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (third) setConfirming(true);
          else void give(false);
        }}
      >
        <div className={styles.field}>
          <span className={styles.label}>{t("Djelatnost")}</span>
          <div className={styles.value}>
            <span dir="auto">
              {business.title}
              {business.city && (
                <>
                  {" · "}
                  <bdi>{business.city}</bdi>
                </>
              )}
            </span>
            <span className={styles.pill} data-kind={business.count ? "bad" : "off"}>
              {t("{count} od 3", { count: business.count })}
            </span>
          </div>
        </div>
        {report && (
          <div className={styles.field}>
            <span className={styles.label}>{t("Prijava")}</span>
            <p className={styles.sheetText} dir="auto">
              {report.details}
            </p>
          </div>
        )}
        <fieldset className={styles.field}>
          <legend>{t("Koje pravilo")}</legend>
          <div className={styles.chips}>
            {moderationRuleIds.map((id) => (
              <button key={id} type="button" aria-pressed={rule === id} onClick={() => setRule(id)}>
                {t(moderationRules[id])}
              </button>
            ))}
          </div>
        </fieldset>
        <div className={styles.field}>
          <label htmlFor="warning-finding">{t("Šta je utvrđeno")}</label>
          <textarea
            id="warning-finding"
            rows={4}
            maxLength={moderationLimits.finding[1]}
            value={finding}
            onChange={(event) => setFinding(event.target.value)}
          />
          <small>
            {fromInspection?.visitedOn
              ? t("Nalaz inspektora, nenajavljena posjeta {date}", {
                  date: localDate(fromInspection.visitedOn, locale),
                })
              : t("Najmanje 10 znakova.")}
          </small>
        </div>
        <div className={styles.field}>
          <span className={styles.label}>{t("Dokaz")}</span>
          {fromInspection && fromInspection.images.length > 0 && (
            <PhotoPicker
              stored={fromInspection.images}
              storedUrl={(slot) => api.imagePath("inspection", fromInspection.id, slot)}
              picked={[]}
            />
          )}
          <PhotoPicker
            picked={photos}
            disabled={busy}
            onPick={(photo) => setPhotos((current) => [...current, photo])}
            onRemove={(slot) =>
              setPhotos((current) => current.filter((photo) => photo.slot !== slot))
            }
            onRefused={() => setError(msg("Fotografija mora biti JPEG, PNG ili WebP do 4 MB."))}
          />
          <small>{t("Fotografija, račun ili zapis posjete. Vidi ga samo administracija.")}</small>
        </div>
        <fieldset className={styles.field}>
          <legend>{t("Ko je utvrdio")}</legend>
          <div className={styles.chips}>
            <button type="button" aria-pressed={Boolean(fromInspection)} disabled={!fromInspection}>
              {t(warningSources.inspector)}
            </button>
            <button type="button" aria-pressed={!fromInspection} disabled={Boolean(fromInspection)}>
              {t(warningSources.administration)}
            </button>
          </div>
        </fieldset>
        {error && (
          <p className={styles.alert} role="alert">
            {t(error)}
          </p>
        )}
        <button
          type="submit"
          className={`${styles.button} ${styles.wide}`}
          data-kind="main"
          disabled={!ready}
        >
          {busy ? t("Spremanje…") : t("Daj opomenu")}
        </button>
      </form>
      <p className={styles.note}>
        {t(
          "Opomenu daje administracija kad inspektor potvrdi nalaz. Vlasnik dobija email s pravilom i opisom.",
        )}
      </p>
      <Sheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t("Treća opomena za {title}", { title: business.title })}
        closeLabel={t("Zatvori")}
      >
        <p className={styles.sheetText}>
          {t("{title} se suspenduje: ne vidi se u pretrazi, na mapi ni na profilu.", {
            title: business.title,
          })}
        </p>
        <p className={styles.sheetText}>
          {t("Nalog i ostale djelatnosti ostaju. Vlasnik odmah dobija email s razlogom.")}
        </p>
        {error && (
          <p className={styles.alert} role="alert">
            {t(error)}
          </p>
        )}
        <div className={styles.sheetActions}>
          <button
            type="button"
            className={`${styles.button} ${styles.wide}`}
            data-kind="strong-danger"
            disabled={!ready}
            onClick={() => void give(true)}
          >
            {busy ? t("Spremanje…") : t("Daj opomenu i suspenduj djelatnost")}
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.wide}`}
            onClick={() => setConfirming(false)}
          >
            {t("Odustani")}
          </button>
        </div>
      </Sheet>
    </main>
  );
}
