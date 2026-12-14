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
import { AdminScreen, Avatar, Note } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { useI18n } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { WarningDots } from "./AccountWarnings";
import { idempotencyKey, moderationErrorText } from "./errors";
import look from "./inspection.module.css";
import styles from "./moderation.module.css";
import { PhotoPicker, type PickedPhoto } from "./PhotoPicker";
import warn from "./warnings.module.css";

const api = createModerationAdminApi();

/**
 * Screens 2 and 3 (prototype v5 "opomene/nova"): the business with its count, the rule, what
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

  const screen = {
    title: business.title,
    // The owner's name is read for the administration alone (owner, 2026-12-11).
    description:
      business.ownerName || business.city ? (
        <>
          {business.ownerName && t("Vlasnik: {ime}", { ime: business.ownerName })}
          {business.ownerName && business.city && ", "}
          {business.city && <bdi>{business.city}</bdi>}
        </>
      ) : undefined,
    backHref: back,
    backLabel: t("Nazad"),
  };
  if (result)
    return (
      <AdminScreen {...screen} design="new-warning" detail>
        <div className={warn.form}>
          <Note tone="ok" icon="check" role="status">
            {result.suspended
              ? t("Treća opomena je data i djelatnost je suspendovana. Vlasnik dobija email.")
              : t("Opomena {count} od 3 je data. Vlasnik dobija email.", {
                  count: result.sequence,
                })}
          </Note>
          {photosFailed > 0 && (
            <Note tone="error" icon="warning" role="alert">
              {t("Neke fotografije nisu dodane. Dokaz se dodaje najkasnije 24 sata nakon opomene.")}
            </Note>
          )}
          <div className={warn.actions}>
            <Link className="button button-ink" href={back}>
              {t("Opomene po djelatnostima")}
            </Link>
            <Link className="button" href={moderationPaths.queue}>
              {t("Nalazi i prijave")}
            </Link>
          </div>
        </div>
      </AdminScreen>
    );
  if (business.suspended || (inspection && !fromInspection))
    return (
      <AdminScreen {...screen} design="new-warning" detail>
        <Note tone="error" icon="warning" role="alert">
          {business.suspended
            ? t("Djelatnost je suspendovana. Nova opomena nije moguća.")
            : t("Ovaj nalaz više ne čeka opomenu.")}
        </Note>
      </AdminScreen>
    );
  return (
    <AdminScreen {...screen} design="new-warning" detail>
      <form
        className={`${warn.form} ${warn.sheetCard}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (third) setConfirming(true);
          else void give(false);
        }}
      >
        <div className={warn.businessHead}>
          <span className={warn.who}>
            <Avatar name={business.title} />
            <span className={kit.whoText}>
              <b>{t("Opomene ove djelatnosti")}</b>
              <span>{t("{count} od 3", { count: business.count })}</span>
            </span>
          </span>
          <WarningDots count={business.count} suspended={false} />
        </div>
        {third && (
          <Note tone="error" icon="warning">
            <b>{t("Treća opomena za {title}", { title: business.title })}</b>
            <br />
            {t("{title} se suspenduje: ne vidi se u pretrazi, na mapi ni na profilu.", {
              title: business.title,
            })}{" "}
            {t("Nalog i ostale djelatnosti ostaju. Vlasnik odmah dobija email s razlogom.")}
          </Note>
        )}
        {report && (
          <div className={kit.field}>
            <span className={kit.fieldLabel}>{t("Prijava")}</span>
            <p className={kit.quote} dir="auto">
              {report.details}
            </p>
          </div>
        )}
        <fieldset className={look.choice}>
          <legend>{t("Koje pravilo")}</legend>
          {moderationRuleIds.map((id) => (
            <button key={id} type="button" aria-pressed={rule === id} onClick={() => setRule(id)}>
              {t(moderationRules[id])}
            </button>
          ))}
        </fieldset>
        <label className={kit.field} htmlFor="warning-finding">
          <span className={kit.fieldLabel}>{t("Šta je utvrđeno")}</span>
          <textarea
            id="warning-finding"
            className={`${kit.input} ${look.textarea}`}
            rows={5}
            maxLength={moderationLimits.finding[1]}
            value={finding}
            onChange={(event) => setFinding(event.target.value)}
            aria-describedby="warning-finding-hint"
          />
          <small id="warning-finding-hint" className={look.hint}>
            {fromInspection?.visitedOn
              ? t("Nalaz inspektora, nenajavljena posjeta {date}", {
                  date: localDate(fromInspection.visitedOn, locale),
                })
              : t("Najmanje 10 znakova. Upisano: {n}", { n: length })}
          </small>
        </label>
        <div className={kit.field}>
          <span className={kit.fieldLabel}>{t("Dokaz")}</span>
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
          <small className={look.hint}>
            {t("Fotografija, račun ili zapis posjete. Vidi ga samo administracija.")}
          </small>
        </div>
        <fieldset className={look.choice}>
          <legend>{t("Ko je utvrdio")}</legend>
          <button type="button" aria-pressed={Boolean(fromInspection)} disabled={!fromInspection}>
            {t(warningSources.inspector)}
          </button>
          <button type="button" aria-pressed={!fromInspection} disabled={Boolean(fromInspection)}>
            {t(warningSources.administration)}
          </button>
        </fieldset>
        {error && (
          <Note tone="error" icon="warning" role="alert">
            {t(error)}
          </Note>
        )}
        <div className={warn.actions}>
          <Link className={kit.textLink} href={back}>
            {t("Odustani")}
          </Link>
          <button type="submit" className="button button-ink" disabled={!ready}>
            {busy ? t("Spremanje…") : t("Daj opomenu")}
          </button>
        </div>
      </form>
      <p className={`${kit.quiet} ${warn.rule}`}>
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
          <Note tone="error" icon="warning" role="alert">
            {t(error)}
          </Note>
        )}
        <div className={styles.sheetActions}>
          <button
            type="button"
            className="button button-danger"
            disabled={!ready}
            onClick={() => void give(true)}
          >
            {busy ? t("Spremanje…") : t("Daj opomenu i suspenduj djelatnost")}
          </button>
          <button type="button" className="button" onClick={() => setConfirming(false)}>
            {t("Odustani")}
          </button>
        </div>
      </Sheet>
    </AdminScreen>
  );
}
