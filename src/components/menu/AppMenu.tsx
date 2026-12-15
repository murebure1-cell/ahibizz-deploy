"use client";

import Link from "next/link";
import { useState } from "react";
import { appMenuGroups } from "../../lib/app-menu";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { homePath } from "../../lib/front-page";
import { localeNames } from "../../lib/i18n/locales";
import { forgetRememberedArea } from "../../lib/location-area-storage";
import { clearBrowserMessagingRecovery } from "../../lib/messaging-recovery-storage";
import { AccountSwitch } from "../account/AccountSwitch";
import { useAppAppearance } from "../appearance/AppAppearance";
import { ThemeSwitch } from "../appearance/ThemeSwitch";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { useOptionalAppPwa } from "../pwa/AppPwa";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import styles from "./app-menu.module.css";

/** The separate administration account; a member has "Moj profil" instead (meni/page.tsx). */
export type MenuAccount = { id: string; name: string };

/**
 * The menu screen of a guest and of the administration account (drawing "Meni prijedlog",
 * 2026-12-15): the way in or the account, then the places outside the account. A function that
 * is announced but not built shows "Uskoro" and leads nowhere.
 */
export function AppMenu({
  account,
  supportAvailable,
}: {
  account: MenuAccount | null;
  supportAvailable: boolean;
}) {
  const { t, locale } = useI18n();
  const { resetAppearance } = useAppAppearance();
  const installed = useOptionalAppPwa()?.installed ?? true;
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const groups = appMenuGroups(account ? "administration" : "guest", {
    installed,
    playEdition: IS_PLAY_EDITION,
    supportAvailable,
  });
  async function signOut() {
    if (leaving || !account) return;
    setLeaving(true);
    setError("");
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok || (await response.json()).ok !== true) throw new Error("sign-out");
      clearBrowserMessagingRecovery(account.id);
      forgetRememberedArea();
      resetAppearance();
      window.location.assign("/prijava");
    } catch {
      setError(t("Odjava nije uspjela. Pokušaj ponovo."));
      setLeaving(false);
    }
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="app-menu-screen">
      <ScreenBar
        title={t("Meni")}
        backHref={account ? "/administracija" : homePath}
        backLabel={account ? t("Administracija") : t("Početna")}
      />
      {account ? (
        <>
          <Link href="/administracija" className={styles.who} prefetch={false}>
            <span className={styles.avatar} aria-hidden="true">
              <Icon name="shield" />
            </span>
            <span className={styles.whoText}>
              <strong dir="auto">{account.name}</strong>
              <span className={styles.role}>{t("Administracija")}</span>
            </span>
            <Icon name="chevron" className={rowStyles.chevron} />
          </Link>
          <div className={styles.switch}>
            <AccountSwitch currentId={account.id} />
          </div>
        </>
      ) : (
        <RowGroup>
          <Row icon="user" title={t("Prijavi se")} sub={t("ili napravi nalog")} href="/prijava" />
        </RowGroup>
      )}
      {groups.map((group) => (
        <RowGroup key={group.id} title={t(group.title)}>
          {group.rows.map((row) =>
            row.href ? (
              <Row
                key={row.label}
                icon={row.icon}
                title={t(row.label)}
                href={row.href}
                value={row.href === "/jezik" ? localeNames[locale] : undefined}
              />
            ) : (
              <Row
                key={row.label}
                icon={row.icon}
                title={t(row.label)}
                end={<RowPill kind="off">{t("Uskoro")}</RowPill>}
              />
            ),
          )}
          {group.id === "appearance" && <Row icon="moon" title={t("Tema")} end={<ThemeSwitch />} />}
        </RowGroup>
      ))}
      {account && (
        <div className={styles.leave}>
          <button type="button" disabled={leaving} onClick={() => void signOut()}>
            <Icon name="logout" />
            {t("Odjava")}
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </main>
  );
}
