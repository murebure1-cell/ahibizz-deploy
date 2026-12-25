"use client";

import Link from "next/link";
import { appMenuGroups } from "../../lib/app-menu";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { homePath } from "../../lib/front-page";
import { localeNames } from "../../lib/i18n/locales";
import { AccountSwitch } from "../account/AccountSwitch";
import { useSignOut } from "../account/use-sign-out";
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
  const installed = useOptionalAppPwa()?.installed ?? true;
  const { leaving, failed, signOut } = useSignOut(account?.id);
  const groups = appMenuGroups(account ? "administration" : "guest", {
    installed,
    playEdition: IS_PLAY_EDITION,
    supportAvailable,
  });
  const places = groups.flatMap((group) =>
    group.id === "ahibizz"
      ? group.rows.flatMap((row) => (row.href ? [{ ...row, href: row.href }] : []))
      : [],
  );
  // What is announced but not open yet stays a row that says "Uskoro".
  const lists = groups
    .map((group) =>
      group.id === "ahibizz" ? { ...group, rows: group.rows.filter((row) => !row.href) } : group,
    )
    .filter((group) => group.rows.length > 0);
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
      {/* The places of AhiBizz as coloured tiles, as in the Play app. */}
      {places.length > 0 && (
        <nav className={styles.tiles} aria-label="AhiBizz">
          {places.map((row) => (
            <Link
              key={row.href}
              href={row.href}
              className={styles.tile}
              data-place={row.icon}
              prefetch={false}
            >
              <Icon name={row.icon} />
              {t(row.label)}
            </Link>
          ))}
        </nav>
      )}
      {lists.map((group) => (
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
          {failed && <p role="alert">{t("Odjava nije uspjela. Pokušaj ponovo.")}</p>}
        </div>
      )}
    </main>
  );
}
