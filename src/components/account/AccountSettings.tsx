"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { blockedPeoplePath } from "../../lib/account-blocks";
import { accountChoicesRequest } from "../../lib/account-choices";
import {
  AccountSettingsError,
  accountSettingsActorRequest,
  accountSettingsError,
  accountSettingsRequest,
  appearanceUpdate,
  readAccountSettings,
} from "../../lib/account-settings";
import { accountShortcuts } from "../../lib/account-shortcuts";
import type { Appearance } from "../../lib/appearance";
import { localeNames, locales } from "../../lib/i18n/locales";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { memberCardPath } from "../../lib/member-card";
import {
  type MessagePolicy,
  messagePolicyPath,
  messagePolicyRequest,
} from "../../lib/message-policy";
import { marketingPath } from "../../lib/social-posts";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { useAppAppearance } from "../appearance/AppAppearance";
import { chooseLocale, chosenLocale, type LanguageChoice } from "../i18n/LanguagePicker";
import { useI18n } from "../i18n/LocaleProvider";
import { DevicePush } from "../pwa/DevicePush";
import { RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import { ListRow } from "./AccountRows";
import { ProfileVisibilityScreen, SwitchRow } from "./PrivacyScreens";
import styles from "./settings.module.css";

const choices = [
  { value: "system", label: msg("Uređaj") },
  { value: "light", label: msg("Svijetla") },
  { value: "dark", label: msg("Tamna") },
] as const;
/** Preuzmi svoje podatke: on the list and again under "Podaci" on Privatnost, as drawn. */
const dataExportPath = "/nalog/podaci";
const policyNames: Record<MessagePolicy, string> = {
  everyone: msg("Svi"),
  allowed: msg("Samo osobe koje dopustim"),
  nobody: msg("Niko"),
};

export type SettingsView = "list" | "security" | "privacy" | "notifications" | "language";
const views: Record<string, SettingsView> = {
  sigurnost: "security",
  privatnost: "privacy",
  obavijesti: "notifications",
  jezik: "language",
};
/** The settings' screen named by `?prikaz=`; anything else is the list. */
export function settingsView(value: string | null | undefined): SettingsView {
  return value && Object.hasOwn(views, value) ? (views[value] as SettingsView) : "list";
}

type Props = {
  initial: SafeAccountProfile;
  active?: boolean;
  /** Which screen of the settings is open: the list or one of its own screens (`?prikaz=`). */
  view?: SettingsView;
  /** As drawn, Postavke end with Odjava. */
  onLogout?: () => void;
  /**
   * The separate administration account (owner, 2026-12-03): no personal profile, verification,
   * notification kinds, privacy choices, sisters' benefits or deleting; the password, Google,
   * the sign-ins, language and look stay.
   */
  administration?: boolean;
  /** Whether the personal profile carries the verification badge; null while that is unknown. */
  verified?: boolean | null;
  request?: typeof accountSettingsRequest;
  onConfirmed?: (account: SafeAccountProfile) => void;
};

export function AccountSettings(props: Props) {
  return <SettingsWorkspace key={props.initial.id} {...props} />;
}

function SettingsWorkspace({
  initial,
  active = true,
  view = "list",
  onLogout,
  administration = false,
  verified = null,
  request = accountSettingsRequest,
  onConfirmed,
}: Props) {
  const { t, locale } = useI18n();
  // As on the Jezik screen: "Automatski" while no language was chosen by hand on this device.
  const [languageChoice, setLanguageChoice] = useState<LanguageChoice | null>(null);
  useEffect(() => setLanguageChoice(chosenLocale()), []);
  const { setAppearance, resetAppearance } = useAppAppearance();
  const [account, setAccount] = useState(initial);
  const scopedRequest = useMemo(
    () => accountSettingsActorRequest(initial.id, request),
    [initial.id, request],
  );
  const [confirmed, setConfirmed] = useState<Appearance>(initial.appearance),
    [draft, setDraft] = useState<Appearance>(initial.appearance),
    [loaded, setLoaded] = useState(false),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false),
    [blocked, setBlocked] = useState(false),
    [accessLost, setAccessLost] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const deviceNotifications = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!active || view !== "notifications") return;
    const frame = window.requestAnimationFrame(() => {
      deviceNotifications.current?.focus({ preventScroll: true });
      deviceNotifications.current?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [active, view]);
  const live = useRef(false),
    attempted = useRef(false),
    writing = useRef(false),
    revision = useRef(0),
    controller = useRef<AbortController | null>(null),
    boundary = useRef(scopedRequest),
    changed = useRef(onConfirmed);
  boundary.current = scopedRequest;
  changed.current = onConfirmed;
  // biome-ignore lint/correctness/useExhaustiveDependencies: A changed transport starts a new authority epoch and invalidates its pending acknowledgements.
  useEffect(() => {
    live.current = true;
    attempted.current = false;
    writing.current = false;
    setLoaded(false);
    setBlocked(false);
    setSaving(false);
    setError("");
    setNotice("");
    setAccessLost(false);
    return () => {
      live.current = false;
      revision.current++;
      controller.current?.abort();
      // React's mount effect replay must start a fresh read after aborting the first one.
      attempted.current = false;
    };
  }, [scopedRequest]);

  const denied = useCallback(
    (failure: unknown) => {
      if (
        failure instanceof AccountSettingsError &&
        (failure.status === 401 || failure.status === 403)
      ) {
        setAccessLost(true);
        setLoaded(false);
        resetAppearance();
      }
    },
    [resetAppearance],
  );
  const load = useCallback(async () => {
    if (writing.current) return;
    attempted.current = true;
    controller.current?.abort();
    const current = ++revision.current,
      abort = new AbortController();
    controller.current = abort;
    const timeout = window.setTimeout(() => abort.abort(), 20000);
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const account = readAccountSettings(
        await scopedRequest({ signal: abort.signal }),
        initial.id,
      );
      if (!live.current || boundary.current !== scopedRequest || current !== revision.current)
        return;
      if (abort.signal.aborted) throw new AccountSettingsError(408, "ACCOUNT_UNAVAILABLE");
      setConfirmed(account.appearance);
      setDraft(account.appearance);
      setLoaded(true);
      setBlocked(false);
      setAccessLost(false);
      setAppearance(account.appearance);
      setAccount(account);
      changed.current?.(account);
    } catch (failure) {
      if (!live.current || boundary.current !== scopedRequest || current !== revision.current)
        return;
      setBlocked(true);
      setError(t(accountSettingsError(failure)));
      denied(failure);
    } finally {
      window.clearTimeout(timeout);
      if (live.current && boundary.current === scopedRequest && current === revision.current)
        setLoading(false);
    }
  }, [initial.id, scopedRequest, setAppearance, denied, t]);
  useEffect(() => {
    if (!active) {
      attempted.current = false;
      return;
    }
    if (!attempted.current) void load();
  }, [active, load]);

  /** The theme is saved the moment it is chosen; `next` is that choice. */
  async function save(next: Appearance = draft) {
    if (!active || writing.current || loading || !loaded || blocked || next === confirmed) return;
    writing.current = true;
    controller.current?.abort();
    const current = ++revision.current,
      abort = new AbortController(),
      body = JSON.stringify(appearanceUpdate(next, confirmed));
    controller.current = abort;
    const timeout = window.setTimeout(() => abort.abort(), 20000);
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const account = readAccountSettings(
        await scopedRequest({ method: "PATCH", body, signal: abort.signal }),
        initial.id,
        next,
      );
      if (!live.current || boundary.current !== scopedRequest || current !== revision.current)
        return;
      if (abort.signal.aborted) throw new AccountSettingsError(408, "ACCOUNT_UNAVAILABLE");
      setConfirmed(account.appearance);
      setDraft(account.appearance);
      setAppearance(account.appearance);
      setAccount(account);
      changed.current?.(account);
      setNotice(t("Postavke su sačuvane."));
    } catch (failure) {
      if (!live.current || boundary.current !== scopedRequest || current !== revision.current)
        return;
      // A network failure may happen after COMMIT. Read the saved value before a new intent.
      setBlocked(true);
      setError(t(accountSettingsError(failure)));
      denied(failure);
    } finally {
      window.clearTimeout(timeout);
      if (live.current && boundary.current === scopedRequest && current === revision.current) {
        writing.current = false;
        setSaving(false);
      }
    }
  }

  const own = active && !accessLost && request === accountSettingsRequest;
  // The person's own choices; the administration account has none of them.
  const personalChoices = own && !administration;
  // The options for sisters and who may write; read only for the signed-in account's own screen.
  const [benefits, setBenefits] = useState<boolean | null>(null),
    [benefitsBusy, setBenefitsBusy] = useState(false),
    [benefitsError, setBenefitsError] = useState(false),
    [writers, setWriters] = useState<{ policy: MessagePolicy; requests: number } | null>(null),
    // A read that failed is said so: "Isključeno" or a hidden row would state what is not known.
    [unread, setUnread] = useState({ benefits: false, writers: false });
  useEffect(() => {
    if (!personalChoices) return;
    const abort = new AbortController();
    accountChoicesRequest(initial.id, undefined, abort.signal)
      .then((value) => setBenefits(value.sistersBenefits))
      .catch(() => {
        if (!abort.signal.aborted) setUnread((now) => ({ ...now, benefits: true }));
      });
    messagePolicyRequest(initial.id, undefined, abort.signal)
      .then((value) => setWriters({ policy: value.policy, requests: value.requestCount }))
      .catch(() => {
        if (!abort.signal.aborted) setUnread((now) => ({ ...now, writers: true }));
      });
    return () => abort.abort();
  }, [personalChoices, initial.id]);
  async function changeBenefits(sistersBenefits: boolean) {
    if (benefitsBusy) return;
    setBenefitsBusy(true);
    setBenefitsError(false);
    try {
      setBenefits((await accountChoicesRequest(initial.id, { sistersBenefits })).sistersBenefits);
    } catch {
      setBenefitsError(true);
    } finally {
      setBenefitsBusy(false);
    }
  }
  const openRequests = writers && writers.policy !== "everyone" ? writers.requests : 0;
  const listPath = accountShortcuts.settings;
  const feedback = (
    <div className={styles.feedback}>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      {blocked && !accessLost && (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.quiet}
            disabled={loading || saving}
            onClick={() => void load()}
          >
            {t("Osvježi postavke")}
          </button>
        </div>
      )}
      {accessLost && (
        <Link className={styles.login} href="/prijava?nastavi=%2Fnalog%3Fodjeljak%3Dpostavke">
          {t("Prijavi se ponovo")}
        </Link>
      )}
    </div>
  );

  if (view === "language")
    return (
      <div className={styles.settings} aria-busy={loading || saving} data-settings-view="language">
        <ScreenBar title={t("Jezik i izgled")} backHref={listPath} backLabel={t("Nazad")} />
        {/* iPhone look (2026-12-14): each choice a row of a grouped card, its mark at the end. */}
        <fieldset className={styles.choiceGroup}>
          <legend>{t("Jezik")}</legend>
          <div className={rowStyles.card}>
            {(["auto", ...locales] as LanguageChoice[]).map((value) => (
              <label key={value} className={rowStyles.row} data-selected={languageChoice === value}>
                <span
                  className={`${rowStyles.text} ${rowStyles.title}`}
                  lang={value === "auto" ? undefined : value}
                  dir="auto"
                >
                  {value === "auto" ? t("Automatski") : localeNames[value]}
                </span>
                <input
                  type="radio"
                  className={rowStyles.radio}
                  name="language"
                  value={value}
                  checked={languageChoice === value}
                  onChange={() => {
                    setLanguageChoice(value);
                    chooseLocale(value);
                  }}
                />
              </label>
            ))}
          </div>
        </fieldset>
        <p className={rowStyles.footnote}>{t("Sadržaj koji ljudi upišu ne prevodi se.")}</p>
        <fieldset className={styles.choiceGroup} disabled={loading || saving || !loaded || blocked}>
          <legend>{t("Tema aplikacije")}</legend>
          <div className={rowStyles.card}>
            {choices.map((choice) => (
              <label
                key={choice.value}
                className={rowStyles.row}
                data-selected={draft === choice.value}
              >
                <span className={`${rowStyles.text} ${rowStyles.title}`}>{t(choice.label)}</span>
                <input
                  type="radio"
                  className={rowStyles.radio}
                  name="appearance"
                  value={choice.value}
                  checked={draft === choice.value}
                  onChange={() => {
                    setDraft(choice.value);
                    setNotice("");
                    void save(choice.value);
                  }}
                />
              </label>
            ))}
          </div>
        </fieldset>
        {feedback}
      </div>
    );

  if (view === "security")
    return (
      <div className={styles.settings} data-settings-view="security">
        <ScreenBar title={t("Prijava i sigurnost")} backHref={listPath} backLabel={t("Nazad")} />
        <RowGroup title={t("Prijava")}>
          <ListRow
            title={t("Lozinka")}
            href="/nalog/lozinka"
            end={<span className={styles.linkWord}>{t("Promijeni lozinku")}</span>}
          />
          {!administration && <ListRow title={t("Google nalog")} href="/nalog/google" />}
          <ListRow title={t("Aktivne prijave")} href="/nalog/prijave" />
        </RowGroup>
        <p className={rowStyles.footnote}>
          {t("Ne prepoznaješ neki uređaj?")} {t("Odjavi ga i promijeni lozinku.")}
        </p>
        {!administration && (
          <RowGroup title={t("Nalog")}>
            <ListRow
              title={t("Brisanje naloga")}
              sub={t("Šalješ zahtjev podršci. Prije toga vidiš šta se briše.")}
              href="/brisanje-naloga"
            />
          </RowGroup>
        )}
      </div>
    );

  if (view === "privacy" && personalChoices)
    return (
      <div className={styles.settings} data-settings-view="privacy">
        <ScreenBar title={t("Privatnost")} backHref={listPath} backLabel={t("Nazad")} />
        {/* As drawn: Vidljivost profila and Šta drugi vide stand on this screen itself. */}
        <ProfileVisibilityScreen accountId={initial.id} />
        <RowGroup>
          <SwitchRow
            title={t("Pogodnosti za sestre")}
            sub={
              benefits === null
                ? unread.benefits
                  ? t("Podaci trenutno nisu dostupni.")
                  : undefined
                : benefits
                  ? t("Uključeno. Nalog je isti za sve.")
                  : t("Isključeno. Nalog je isti za sve.")
            }
            checked={benefits ?? false}
            disabled={benefits === null || benefitsBusy}
            onChange={(next) => void changeBenefits(next)}
          />
        </RowGroup>
        <RowGroup title={t("Poruke")}>
          {/* Every account chooses who may write, with the options for sisters on or off. */}
          <ListRow
            title={t("Ko ti može pisati")}
            sub={
              writers
                ? t(policyNames[writers.policy])
                : unread.writers
                  ? t("Podaci trenutno nisu dostupni.")
                  : undefined
            }
            value={
              openRequests > 0
                ? t(
                    bosnianForm(
                      openRequests,
                      msg("{count} zahtjev"),
                      msg("{count} zahtjeva"),
                      msg("{count} zahtjeva"),
                    ),
                    { count: openRequests },
                  )
                : undefined
            }
            href={messagePolicyPath}
          />
          <ListRow title={t("Blokirani korisnici")} href={blockedPeoplePath} />
        </RowGroup>
        <RowGroup title={t("Podaci")}>
          <ListRow title={t("Preuzmi svoje podatke")} href={dataExportPath} />
        </RowGroup>
        {benefitsError && (
          <div className={styles.feedback}>
            <p role="alert" className={styles.error}>
              {t("Postavka nije sačuvana. Pokušaj ponovo.")}
            </p>
          </div>
        )}
      </div>
    );

  if (view === "notifications" && personalChoices)
    return (
      <div className={styles.settings} data-settings-view="notifications">
        <ScreenBar title={t("Obavijesti")} backHref={listPath} backLabel={t("Nazad")} />
        <section
          className={styles.push}
          ref={deviceNotifications}
          tabIndex={-1}
          aria-label={t("Obavijesti na uređaju")}
        >
          <DevicePush actor={initial.id} />
        </section>
        <RowGroup title={t("Vrste obavijesti")}>
          <ListRow
            icon="bell"
            title={t("Vrste obavijesti")}
            sub={t("Poruke, termini, reels · telefon i email")}
            href="/nalog/obavijesti/postavke"
          />
        </RowGroup>
      </div>
    );

  const settingsPath = (screen: string) => `${listPath}&prikaz=${screen}`;
  return (
    <div className={styles.settings} aria-busy={loading || saving} data-settings-view="list">
      <ScreenBar
        title={t("Postavke naloga")}
        backHref={administration ? "/administracija" : "/nalog"}
        backLabel={t("Nazad")}
      />
      {own && (
        <p className={rowStyles.lead} dir="auto">
          {account.name} · {account.email}
        </p>
      )}
      <div className={`${rowStyles.card} ${styles.list}`}>
        {own && !administration && (
          <ListRow
            icon="user"
            title={t("Lični podaci")}
            href="/nalog?odjeljak=profil"
            end={
              account.emailVerified ? undefined : <RowPill kind="wait">{t("Čeka potvrdu")}</RowPill>
            }
          />
        )}
        {own && (
          <ListRow
            icon="lock"
            title={t("Prijava i sigurnost")}
            sub={
              administration
                ? t("Lozinka, aktivne prijave")
                : t("Lozinka, Google nalog, aktivne prijave")
            }
            href={settingsPath("sigurnost")}
          />
        )}
        {personalChoices && (
          <ListRow
            icon="eye"
            title={t("Privatnost")}
            sub={t("Vidljivost profila, ko ti može pisati, blokirani")}
            href={settingsPath("privatnost")}
          />
        )}
        {personalChoices && (
          <ListRow
            icon="bell"
            title={t("Obavijesti")}
            sub={t("Poruke, termini, reels · telefon i email")}
            href={settingsPath("obavijesti")}
          />
        )}
        {personalChoices && (
          <ListRow
            icon="shield"
            title={t("Verifikacija profila")}
            value={
              verified === null ? undefined : verified ? t("Verifikovan") : t("Nije verifikovan")
            }
            href="/nalog/verifikacija"
          />
        )}
        <ListRow
          icon="globe"
          title={t("Jezik i izgled")}
          value={languageChoice === "auto" ? t("Automatski") : localeNames[locale]}
          href={settingsPath("jezik")}
        />
        {personalChoices && (
          <>
            <ListRow icon="card" title={t("Moja članska kartica")} href={memberCardPath} />
            <ListRow icon="medal" title={t("Bedževi")} href="/nalog/bedzevi" />
            <ListRow icon="mobile" title={t("Prijava u aplikaciju")} href="/nalog/aplikacija" />
            <ListRow
              icon="megaphone"
              title={t("Marketing")}
              sub={t("Objave tvojih djelatnosti na AhiBizz mrežama")}
              href={marketingPath}
            />
            <ListRow icon="download" title={t("Preuzmi svoje podatke")} href={dataExportPath} />
            <ListRow
              icon="trash"
              title={t("Brisanje naloga")}
              href="/brisanje-naloga"
              tone="danger"
            />
          </>
        )}
      </div>
      {feedback}
      {administration && onLogout && (
        <div className={styles.logoutWrap}>
          <button type="button" className="button button-ink button-block" onClick={onLogout}>
            {t("Odjava")}
          </button>
        </div>
      )}
    </div>
  );
}
