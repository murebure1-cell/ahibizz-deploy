"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { adminBusinessPath } from "../../lib/admin-navigation";
import { accountDate } from "../../lib/display-date";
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
import { AdminScreen } from "../admin/AdminScreen";
import { CaseHead, caseStyles } from "../admin/CaseCard";
import { panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { idempotencyKey, moderationErrorText } from "./errors";
import { PhotoPicker, type PickedPhoto } from "./PhotoPicker";

const api = createModerationAdminApi();

/**
 * "Nova opomena": the business with its count, the rule, what was found (from the inspector's
 * finding when the warning follows one), evidence photos and who found it. The third warning is confirmed in a sheet first, because it suspends the business.
 * Photos are sent after the warning exists, since a warning is never changed afterwards.
 */
export function NewWarning({ draft }: { draft: WarningDraft }) {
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
  const frame = {
    title: "Nova opomena",
    back: draft.inspection
      ? { href: moderationPaths.queue, label: "Opomene" }
      : { href: back, label: "Nalog" },
    design: "new-warning",
  };
  if (result)
    return (
      <AdminScreen {...frame}>
        <p className={panel.done} role="status">
          {result.suspended
            ? "Treća opomena je data i djelatnost je suspendovana. Vlasnik dobija email."
            : `Opomena ${result.sequence} od ${warningLimit} je data. Vlasnik dobija email.`}
        </p>
        {photosFailed > 0 && (
          <p className={panel.error} role="alert">
            Neke fotografije nisu dodane. Dokaz se dodaje najkasnije 24 sata nakon opomene.
          </p>
        )}
        <div className={caseStyles.actions}>
          <Link className={panel.main} href={back}>
            Opomene naloga
          </Link>
          <Link className={panel.quiet} href={moderationPaths.queue}>
            Sve opomene
          </Link>
        </div>
      </AdminScreen>
    );
  if (business.suspended || (inspection && !fromInspection))
    return (
      <AdminScreen {...frame}>
        <p className={panel.error} role="alert">
          {business.suspended
            ? "Djelatnost je suspendovana. Nova opomena nije moguća."
            : "Ovaj nalaz više ne čeka opomenu."}
        </p>
      </AdminScreen>
    );
  return (
    <AdminScreen {...frame}>
      <form
        className={panel.card}
        onSubmit={(event) => {
          event.preventDefault();
          if (third) setConfirming(true);
          else void give(false);
        }}
      >
        <CaseHead
          title={business.title}
          sub={[
            business.city,
            business.count ? `${business.count} od ${warningLimit}` : "bez opomena",
          ]
            .filter(Boolean)
            .join(" · ")}
          href={adminBusinessPath(business.id)}
          link="Otvori djelatnost"
        />
        {report && (
          <blockquote className={caseStyles.quote}>
            <p>Prijava</p>
            <p dir="auto">{report.details}</p>
          </blockquote>
        )}
        <fieldset className={panel.chips}>
          <legend>Koje pravilo</legend>
          {moderationRuleIds.map((id) => (
            <button key={id} type="button" aria-pressed={rule === id} onClick={() => setRule(id)}>
              {moderationRules[id]}
            </button>
          ))}
        </fieldset>
        <label className={panel.field}>
          <span>
            {fromInspection?.visitedOn
              ? `Šta je utvrđeno. Nalaz inspektora, nenajavljena posjeta ${accountDate(fromInspection.visitedOn)}`
              : "Šta je utvrđeno, najmanje 10 znakova"}
          </span>
          <textarea
            className={panel.input}
            rows={4}
            maxLength={moderationLimits.finding[1]}
            value={finding}
            onChange={(event) => setFinding(event.target.value)}
          />
        </label>
        <div className={panel.field}>
          <span>Dokaz: fotografija, račun ili zapis posjete. Vidi ga samo administracija.</span>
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
            onRefused={() => setError("Fotografija mora biti JPEG, PNG ili WebP do 4 MB.")}
          />
        </div>
        {error && !confirming && (
          <p className={panel.error} role="alert">
            {error}
          </p>
        )}
        <div className={caseStyles.actions}>
          <button type="submit" className={panel.main} disabled={!ready}>
            {busy ? "Čuvam…" : "Daj opomenu"}
          </button>
        </div>
      </form>
      <p className={panel.note}>
        {`Utvrdio: ${warningSources[fromInspection ? "inspector" : "administration"]}. `}
        Vlasnik dobija email s pravilom i opisom. Treća opomena suspenduje djelatnost.
      </p>
      <Sheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Treća opomena za ${business.title}`}
        closeLabel="Zatvori"
      >
        <div className={caseStyles.form}>
          <p className={panel.lead}>
            {business.title} se suspenduje: ne vidi se u pretrazi, na mapi ni na profilu. Nalog i
            ostale djelatnosti ostaju. Vlasnik odmah dobija email s razlogom.
          </p>
          {error && (
            <p className={panel.error} role="alert">
              {error}
            </p>
          )}
          <div className={caseStyles.actions}>
            <button
              type="button"
              className={panel.danger}
              disabled={!ready}
              onClick={() => void give(true)}
            >
              {busy ? "Čuvam…" : "Daj opomenu i suspenduj djelatnost"}
            </button>
            <button type="button" className={panel.quiet} onClick={() => setConfirming(false)}>
              Odustani
            </button>
          </div>
        </div>
      </Sheet>
    </AdminScreen>
  );
}
