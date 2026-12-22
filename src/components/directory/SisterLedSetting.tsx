"use client";

import { useEffect, useRef, useState } from "react";
import type { DirectoryRequest } from "../../lib/directory-client";
import { DirectoryRequestError } from "../../lib/directory-create-submission";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import type { DirectoryBusiness } from "../../server/directory/types";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Switch } from "../ui/Switch";
import { SisterLedPill } from "./SisterLedPill";
import styles from "./sister-led.module.css";

/** The two statements, each saved by its own command. */
const flags = {
  sisterLed: { path: "sestra" },
  womenOnlyService: { path: "zene" },
} as const;
type Flag = keyof typeof flags;

/**
 * The owner's "Vlasnica je sestra" and "Usluga samo za žene" statements in "Uredi djelatnost". Each is
 * saved by its own command and is live at once: no review, no verification, no package. The owner
 * sees the switches and how the page will look; the administration, on somebody else's business,
 * can only take a mark off.
 */
export function SisterLedSetting({
  business,
  summary,
  own,
  disabled = false,
  staff,
  staffDisabled = false,
  onStaff,
  request,
  onChanged,
  onAccessDenied,
}: {
  business: DirectoryBusiness;
  /** The line under the title on the business page, for the preview. */
  summary: string;
  /** Whether the signed-in account owns this business. */
  own: boolean;
  disabled?: boolean;
  /** The staff list of the booking settings, when this business takes appointments. */
  staff?: { people: number; women: number };
  staffDisabled?: boolean;
  /** Opens the booking settings, where the staff are edited. */
  onStaff?: () => void;
  /** Already bound to the signed-in account. */
  request: DirectoryRequest;
  onChanged: (business: DirectoryBusiness) => void;
  onAccessDenied: (failure: unknown) => boolean;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const writing = useRef<AbortController | null>(null);
  // Leaving the form drops the answer; the version did not move, so nothing else goes stale.
  useEffect(() => () => writing.current?.abort(), []);
  const marked = business.sisterLed === true;
  const womenOnly = business.womenOnlyService === true;

  async function change(flag: Flag, next: boolean) {
    if (writing.current || disabled || next === (business[flag] === true)) return;
    const controller = new AbortController();
    writing.current = controller;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const data = await request(`mine/${encodeURIComponent(business.id)}/${flags[flag].path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersion: business.version, [flag]: next }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const saved = data.business;
      if (
        saved?.id !== business.id ||
        saved.version !== business.version ||
        (saved[flag] === true) !== next
      )
        throw new DirectoryRequestError("UNAVAILABLE");
      onChanged(saved);
      setNotice(
        next
          ? msg("Oznaka je uključena.")
          : own
            ? msg("Oznaka je isključena.")
            : msg("Oznaka je uklonjena."),
      );
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (onAccessDenied(failure)) return;
      setError(
        failure instanceof DirectoryRequestError && failure.code === "VERSION_CONFLICT"
          ? msg("Djelatnost je u međuvremenu izmijenjena. Otvori je ponovo.")
          : msg("Oznaka nije sačuvana. Pokušaj ponovo."),
      );
    } finally {
      if (writing.current === controller) {
        writing.current = null;
        setBusy(false);
      }
    }
  }

  const messages = (
    <>
      {notice && (
        <p className={styles.status} role="status">
          {t(notice)}
        </p>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {t(error)}
        </p>
      )}
    </>
  );

  if (!own) {
    // The administration never states this for somebody else; it can only remove a wrong mark.
    if (!marked && !womenOnly && !notice && !error) return null;
    return (
      <section className={styles.setting} aria-label={t("Oznake vlasnika")}>
        {marked && (
          <div className={styles.row}>
            <Icon name="sister" />
            <span className={styles.label}>{t("Oznaka „Vlasnica je sestra“")}</span>
            <button
              type="button"
              className={styles.remove}
              disabled={disabled || busy}
              aria-label={t("Ukloni oznaku „Vlasnica je sestra“")}
              onClick={() => void change("sisterLed", false)}
            >
              {t("Ukloni")}
            </button>
          </div>
        )}
        {womenOnly && (
          <div className={styles.row}>
            <Icon name="people" />
            <span className={styles.label}>{t("Oznaka „Samo za žene“")}</span>
            <button
              type="button"
              className={styles.remove}
              disabled={disabled || busy}
              aria-label={t("Ukloni oznaku „Samo za žene“")}
              onClick={() => void change("womenOnlyService", false)}
            >
              {t("Ukloni")}
            </button>
          </div>
        )}
        {messages}
      </section>
    );
  }

  return (
    <section
      className={styles.setting}
      aria-label={t("Za sestre")}
      data-design="sister-led-setting"
    >
      <h3 className={styles.heading}>{t("Kako izgleda na stranici djelatnosti")}</h3>
      <div className={styles.preview}>
        <bdi className={styles.previewTitle}>{business.title}</bdi>
        <span className={styles.previewLine}>
          {marked && <SisterLedPill />}
          {summary && <bdi>{summary}</bdi>}
          {womenOnly && <span>{t("Samo za žene")}</span>}
        </span>
      </div>
      <h3 className={styles.heading}>{t("Za sestre")}</h3>
      <div className={styles.row}>
        <Icon name="sister" />
        <span className={styles.label}>
          {t("Vlasnica je sestra")}
          <small>{t("Vidi se na kartici i na stranici djelatnosti.")}</small>
        </span>
        <Switch
          checked={marked}
          disabled={disabled || busy}
          label={t("Vlasnica je sestra")}
          onChange={(next) => void change("sisterLed", next)}
        />
      </div>
      <div className={styles.row}>
        <Icon name="people" />
        <span className={styles.label}>
          {t("Usluga samo za žene")}
          <small>{t("Uslugu primaju samo žene i radi žensko osoblje.")}</small>
        </span>
        <Switch
          checked={womenOnly}
          disabled={disabled || busy}
          label={t("Usluga samo za žene")}
          onChange={(next) => void change("womenOnlyService", next)}
        />
      </div>
      {messages}
      <p className={styles.note}>
        {t(
          "Ovo je tvoja izjava. Nije oznaka provjere i ne dolazi s članarinom. Administracija je može ukloniti ako nije tačna.",
        )}
      </p>
      {staff && onStaff && (
        <>
          <h3 className={styles.heading}>{t("Termini")}</h3>
          <button
            type="button"
            className={`${styles.row} ${styles.rowButton}`}
            disabled={staffDisabled}
            title={staffDisabled ? t("Prvo sačuvaj izmjene djelatnosti") : undefined}
            onClick={onStaff}
          >
            <span className={styles.label}>
              {t("Osoblje")}
              <small>
                {staff.people === 0
                  ? t("Nema upisanog osoblja.")
                  : `${t(
                      bosnianForm(
                        staff.people,
                        msg("{count} osoba"),
                        msg("{count} osobe"),
                        msg("{count} osoba"),
                      ),
                      { count: staff.people },
                    )} · ${t(
                      bosnianForm(
                        staff.women,
                        msg("{count} žena"),
                        msg("{count} žene"),
                        msg("{count} žena"),
                      ),
                      { count: staff.women },
                    )}`}
              </small>
            </span>
            <Icon name="chevron" />
          </button>
        </>
      )}
    </section>
  );
}
