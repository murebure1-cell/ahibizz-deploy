"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { blockedPeoplePath } from "../../lib/account-blocks";
import { type AccountChoices, accountChoicesRequest } from "../../lib/account-choices";
import {
  AccountSettingsError,
  accountSettingsActorRequest,
  accountSettingsError,
  accountSettingsRequest,
  appearanceUpdate,
  readAccountSettings,
} from "../../lib/account-settings";
import { languageFromSettings, languagePath } from "../../lib/app-menu";
import type { Appearance } from "../../lib/appearance";
import { localeNames } from "../../lib/i18n/locales";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import {
  type MessagePolicy,
  messagePolicyPath,
  messagePolicyRequest,
  messagePolicyRowShown,
} from "../../lib/message-policy";
import { verificationRequestsOpen } from "../../lib/support-requests";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { useAppAppearance } from "../appearance/AppAppearance";
import { chosenLocale, type LanguageChoice } from "../i18n/LanguagePicker";
import { useI18n } from "../i18n/LocaleProvider";
import { DevicePush } from "../pwa/DevicePush";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import { SuccessMark } from "../ui/SuccessMark";
import { SwitchRow } from "./PrivacyScreens";
import styles from "./settings.module.css";

const choices = [
  { value: "system", label: msg("Automatski") },
  { value: "dark", label: msg("Tamna") },
  { value: "light", label: msg("Svijetla") },
] as const;
const policyNames: Record<MessagePolicy, string> = {
  everyone: msg("Svi"),
  allowed: msg("Samo osobe koje dopustim"),
  nobody: msg("Niko"),
};

type Props = {
  initial: SafeAccountProfile;
  active?: boolean;
  focusNotifications?: boolean;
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
  focusNotifications = false,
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
    if (!active || !focusNotifications) return;
    const frame = window.requestAnimationFrame(() => {
      deviceNotifications.current?.focus({ preventScroll: true });
      deviceNotifications.current?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [active, focusNotifications]);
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
  const [chosen, setChosen] = useState<AccountChoices | null>(null),
    [choiceBusy, setChoiceBusy] = useState(false),
    [choiceError, setChoiceError] = useState(false),
    [writers, setWriters] = useState<{ policy: MessagePolicy; requests: number } | null>(null),
    // A read that failed is said so: "Isključeno" or a hidden row would state what is not known.
    [unread, setUnread] = useState({ benefits: false, writers: false });
  useEffect(() => {
    if (!personalChoices) return;
    const abort = new AbortController();
    accountChoicesRequest(initial.id, undefined, abort.signal)
      .then(setChosen)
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
  const benefits = chosen?.sistersBenefits ?? null;
  async function change(next: Partial<AccountChoices>) {
    if (choiceBusy) return;
    setChoiceBusy(true);
    setChoiceError(false);
    try {
      setChosen(await accountChoicesRequest(initial.id, next));
    } catch {
      setChoiceError(true);
    } finally {
      setChoiceBusy(false);
    }
  }
  const noChoice = chosen === null || choiceBusy;
  const openRequests = writers && writers.policy !== "everyone" ? writers.requests : 0;
  const sessions = <Row icon="phone" title={t("Aktivne prijave")} href="/nalog/prijave" />;
  return (
    <div className={styles.settings} aria-busy={loading || saving}>
      {/* As drawn, Postavke lead back to "Moj profil"; the administration's own to its work. */}
      <ScreenBar
        title={t("Postavke")}
        backHref={administration ? "/administracija" : "/nalog"}
        backLabel={administration ? t("Administracija") : t("Moj profil")}
      />
      <section className={rowStyles.group}>
        <h2>{t("Izgled")}</h2>
        <fieldset
          className={`${rowStyles.segment} ${styles.segments}`}
          disabled={loading || saving || !loaded || blocked}
        >
          <legend className={styles.srOnly}>{t("Tema aplikacije")}</legend>
          {choices.map((choice) => (
            <label key={choice.value} data-selected={draft === choice.value}>
              <input
                type="radio"
                name="appearance"
                value={choice.value}
                checked={draft === choice.value}
                onChange={() => {
                  setDraft(choice.value);
                  setNotice("");
                  void save(choice.value);
                }}
              />
              {t(choice.label)}
            </label>
          ))}
        </fieldset>
      </section>
      <div className={styles.feedback}>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {notice && <SuccessMark compact status as="h3" title={notice} />}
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
      {own && (
        <RowGroup title={t("Račun")}>
          {administration ? (
            <Row icon="shield" title={account.name} sub={account.email} />
          ) : (
            <Row
              icon="user"
              title={t("Lični podaci")}
              sub={`${account.name} · ${account.email}`}
              href="/nalog?odjeljak=profil"
              end={
                account.emailVerified ? undefined : (
                  <RowPill kind="wait">{t("Čeka potvrdu")}</RowPill>
                )
              }
            />
          )}
          <Row
            icon="key"
            title={t("Lozinka")}
            value={t("Promijeni lozinku")}
            href="/nalog/lozinka"
          />
          {!administration && <Row icon="lock" title={t("Google nalog")} href="/nalog/google" />}
          <Row
            icon="globe"
            title={t("Jezik")}
            value={languageChoice === "auto" ? t("Automatski") : localeNames[locale]}
            href={`${languagePath}?od=${languageFromSettings}`}
          />
          {administration ? (
            sessions
          ) : (
            <Row
              icon="shield"
              title={t("Verifikacija profila")}
              sub={t("Ručna provjera. Ne dolazi s članarinom.")}
              value={
                verified === false && verificationRequestsOpen
                  ? t("Zatraži verifikaciju")
                  : undefined
              }
              href="/nalog/verifikacija"
              end={
                verified ? (
                  <RowPill kind="ok">{t("Verifikovan")}</RowPill>
                ) : verified === false && !verificationRequestsOpen ? (
                  <RowPill kind="off">{t("Uskoro")}</RowPill>
                ) : undefined
              }
            />
          )}
        </RowGroup>
      )}
      {personalChoices && (
        <RowGroup title={t("Obavijesti")}>
          <section
            className={styles.push}
            ref={deviceNotifications}
            tabIndex={-1}
            aria-label={t("Obavijesti na uređaju")}
          >
            <DevicePush actor={initial.id} />
          </section>
          <SwitchRow
            icon="bell"
            title={t("Termini i poruke")}
            checked={Boolean(chosen?.pushBookings && chosen.pushMessages)}
            disabled={noChoice}
            onChange={(next) => void change({ pushBookings: next, pushMessages: next })}
          />
          <SwitchRow
            icon="qr"
            title={t("Akcije u blizini")}
            checked={chosen?.pushOffers ?? false}
            disabled={noChoice}
            onChange={(next) => void change({ pushOffers: next })}
          />
          <SwitchRow
            icon="shop"
            title={t("Novi na AhiBizzu")}
            checked={chosen?.pushNews ?? false}
            disabled={noChoice}
            onChange={(next) => void change({ pushNews: next })}
          />
        </RowGroup>
      )}
      {personalChoices && (
        <RowGroup title={t("Privatnost i sigurnost")}>
          <Row icon="eye" title={t("Vidljivost profila")} href="/nalog/vidljivost" />
          <SwitchRow
            icon="sister"
            title={t("Pogodnosti za sestre")}
            sub={
              benefits === null
                ? unread.benefits
                  ? t(
                      "Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.",
                    )
                  : undefined
                : benefits
                  ? t("Uključeno. Nalog je isti za sve.")
                  : t("Isključeno. Nalog je isti za sve.")
            }
            checked={benefits ?? false}
            disabled={noChoice}
            onChange={(next) => void change({ sistersBenefits: next })}
          />
          {/* Shown with the options on, and always while a limit is in force, so it is never hidden. */}
          {messagePolicyRowShown(
            benefits ?? false,
            writers?.policy ?? null,
            !writers && unread.writers,
          ) && (
            <Row
              icon="message"
              title={t("Ko ti može pisati")}
              sub={
                writers
                  ? t(policyNames[writers.policy])
                  : unread.writers
                    ? t(
                        "Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.",
                      )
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
          )}
          <Row icon="block" title={t("Blokirani korisnici")} href={blockedPeoplePath} />
          {sessions}
          <Row
            icon="bell"
            title={t("Vrste obavijesti")}
            sub={t("Poruke, termini, reelovi · telefon i email")}
            href="/nalog/obavijesti/postavke"
          />
          <Row icon="download" title={t("Preuzmi svoje podatke")} href="/nalog/podaci" />
        </RowGroup>
      )}
      {own && choiceError && (
        <div className={styles.feedback}>
          <p role="alert" className={styles.error}>
            {t("Postavka nije sačuvana. Pokušaj ponovo.")}
          </p>
        </div>
      )}
      {personalChoices && (
        <RowGroup>
          <Row icon="help" title={t("Pomoć")} href="/pomoc" />
          <Row icon="doc" title={t("Pravila i privatnost")} href="/privatnost" />
        </RowGroup>
      )}
      {/* Alone and red at the end, as drawn; signing out is at the end of "Moj profil". */}
      {personalChoices && (
        <RowGroup>
          <Row
            icon="trash"
            tone="danger"
            title={t("Brisanje naloga")}
            href="/brisanje-naloga"
            end={false}
          />
        </RowGroup>
      )}
    </div>
  );
}
