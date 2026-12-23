"use client";

import Link from "next/link";
import { type ReactNode, useCallback } from "react";
import { accountShortcuts as path } from "../../lib/account-shortcuts";
import { type ActivityRow, activityTarget } from "../../lib/activity";
import { inboxShows } from "../../lib/arrivals";
import type { HeaderMenuAccount } from "../../lib/header-access";
import type { NavigationDestination } from "../../lib/header-navigation";
import { msg } from "../../lib/i18n/translate";
import { moderationPaths } from "../../lib/moderation";
import { ThemeSwitch } from "../appearance/ThemeSwitch";
import { Icon } from "../Icon";
import { LanguagePicker } from "../i18n/LanguagePicker";
import { useT } from "../i18n/LocaleProvider";
import { useBanner } from "../ui/Toast";
import { AccountSwitch } from "./AccountSwitch";
import styles from "./account-quick-menu.module.css";
import { useActivityWatch } from "./activity-watch";
import { UnreadDot, UnreadThreads } from "./UnreadDot";
import { useSignOut } from "./use-sign-out";

type QuickMenuProps = {
  account: HeaderMenuAccount;
  currentHref: string | null;
  close: () => void;
};

export function AccountQuickMenu(props: QuickMenuProps) {
  return props.account.administration ? (
    <AdministrationQuickMenu {...props} />
  ) : (
    <PersonalQuickMenu {...props} />
  );
}

/**
 * Everyday account destinations. Blocked people and help live in settings and the app groups; what
 * the web bar leaves to this menu (`wide`: the number at Poruke, switching the account, the
 * founder's way into the administration, the theme) shows only beside that bar.
 */
function PersonalQuickMenu({ account, currentHref, close }: QuickMenuProps) {
  const t = useT();
  // Only an account the administration marked "Inspektor" sees its tasks here. The server says
  // so with the account; the menu asks nothing of its own.
  const { inspector } = account;
  // Something new while the app is open drops in from the top; the bell's dot waits until read.
  // The open messages screen announces the conversations it lists, so those are left to it.
  // A message from a person carries no business: the banner then shows the label alone, with
  // the AhiBizz mark, until the activity row names the sender.
  const banner = useBanner();
  const announce = useCallback(
    (row: ActivityRow & { label: string }) => {
      if (row.kind === "message" && inboxShows(row.subjectId)) return;
      const personal = row.kind === "message" && !row.businessTitle;
      banner({
        title: personal ? (row.subjectName ?? "") : (row.businessTitle ?? "AhiBizz"),
        text: personal ? t(row.label) : [t(row.label), row.subjectName].filter(Boolean).join(" · "),
        href: activityTarget(row),
      });
    },
    [banner, t],
  );
  useActivityWatch(account.id, announce);
  const initials = account.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  function link(
    { href, label, icon }: NavigationDestination,
    appearance?: string,
    mark?: ReactNode,
  ) {
    return (
      <Link
        key={href}
        href={href}
        prefetch={false}
        className={appearance ?? styles.row}
        aria-current={currentHref === href ? "page" : undefined}
        data-design="app-menu-item"
        onClick={close}
      >
        <Icon name={icon} />
        <span>{t(label)}</span>
        {mark}
        <Icon name="chevron" className={styles.chevron} />
      </Link>
    );
  }
  return (
    <div className={styles.menu}>
      <Link href="/nalog" className={styles.profile} prefetch={false} onClick={close}>
        <span className={styles.avatar} aria-hidden="true">
          {initials || "A"}
        </span>
        <span className={styles.profileText}>
          {/* On a computer /nalog is "Pregled"; "Moj profil" is an item of the menu beside it. */}
          <span className={styles.narrow}>{t("Moj profil")}</span>
          <span className={styles.wide}>{t("Pregled")}</span>
          <strong>{account.name}</strong>
        </span>
        <Icon name="arrow" />
      </Link>
      <div className={styles.tiles}>
        {link({ href: path.businesses, label: msg("Moje djelatnosti"), icon: "shop" }, styles.tile)}
        {link(
          { href: "/nalog?odjeljak=poruke", label: msg("Poruke"), icon: "message" },
          styles.tile,
          <UnreadThreads className={styles.wide} />,
        )}
      </div>
      <div className={styles.groups}>
        <details
          open={currentHref === path.appointments || currentHref === path.appointmentHistory}
        >
          <summary>
            <Icon name="calendar" />
            <span>{t("Termini")}</span>
            <Icon name="chevron" className={styles.chevron} />
          </summary>
          {link({ href: path.appointments, label: msg("Aktuelni termini"), icon: "calendar" })}
          {link({ href: path.appointmentHistory, label: msg("Historija termina"), icon: "clock" })}
        </details>
        <details
          open={
            currentHref === path.saved ||
            currentHref === path.savedSearches ||
            currentHref === "/blog?sacuvano=1"
          }
        >
          <summary>
            <Icon name="heart" />
            <span>{t("Sačuvano")}</span>
            <Icon name="chevron" className={styles.chevron} />
          </summary>
          {link({ href: path.saved, label: msg("Djelatnosti"), icon: "shop" })}
          {link({ href: path.savedSearches, label: msg("Pretrage"), icon: "search" })}
          {link({ href: "/blog?sacuvano=1", label: msg("Članci"), icon: "info" })}
        </details>
        {inspector &&
          link({ href: moderationPaths.inspection, label: msg("Inspekcija"), icon: "shield" })}
        {link(
          { href: path.notifications, label: msg("Obavijesti"), icon: "bell" },
          undefined,
          <UnreadDot />,
        )}
        {link({ href: path.settings, label: msg("Postavke"), icon: "sliders" })}
        <div className={styles.wide}>
          {account.founder &&
            account.role !== "owner" &&
            link({
              href: "/prijava?administracija=1",
              label: msg("Ulaz u administraciju"),
              icon: "shield",
            })}
          <AccountSwitch currentId={account.id} buttonClassName={styles.row} />
        </div>
      </div>
      <div className={styles.publish}>
        {link({ href: path.newBusiness, label: msg("Dodaj djelatnost"), icon: "shop" })}
        {link({
          href: path.manageReels,
          label: msg("Novi reel"),
          icon: "play",
        })}
      </div>
    </div>
  );
}

/**
 * The separate "AhiBizz administracija" account (owner, 2026-12-03) sees only the administration:
 * no businesses, messages, appointments, saved places or publishing of its own. Its account is
 * the settings, the password, the sign-ins and switching to the personal account.
 */
function AdministrationQuickMenu({ account, currentHref, close }: QuickMenuProps) {
  const t = useT();
  const rows: NavigationDestination[] = [
    { href: path.settings, label: msg("Postavke"), icon: "sliders" },
    { href: "/nalog/lozinka", label: msg("Lozinka"), icon: "key" },
    { href: "/nalog/prijave", label: msg("Aktivne prijave"), icon: "phone" },
  ];
  return (
    <div className={styles.menu}>
      <Link href="/administracija" className={styles.profile} prefetch={false} onClick={close}>
        <span className={styles.avatar} aria-hidden="true">
          <Icon name="shield" />
        </span>
        <span className={styles.profileText}>
          <span>{t("Administracija")}</span>
          <strong dir="auto">{account.name}</strong>
        </span>
        <Icon name="arrow" />
      </Link>
      <div className={styles.groups}>
        {rows.map(({ href, label, icon }) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            className={styles.row}
            aria-current={currentHref === href ? "page" : undefined}
            data-design="app-menu-item"
            onClick={close}
          >
            <Icon name={icon} />
            <span>{t(label)}</span>
            <Icon name="chevron" className={styles.chevron} />
          </Link>
        ))}
        <AccountSwitch currentId={account.id} buttonClassName={styles.row} />
      </div>
    </div>
  );
}

/** Language and sign-out close the whole menu, below the app groups. */
export function AccountMenuFooter({
  account,
  close,
}: {
  account: HeaderMenuAccount;
  close: () => void;
}) {
  const t = useT();
  const { leaving, failed, signOut } = useSignOut(account.id);
  return (
    <div className={styles.preferences}>
      <LanguagePicker className={styles.language} />
      {!account.administration && (
        <div className={`${styles.wide} ${styles.look}`}>
          {t("Izgled")}
          <ThemeSwitch account />
        </div>
      )}
      <button
        type="button"
        className={styles.logout}
        disabled={leaving}
        onClick={() => void signOut().then((left) => left && close())}
      >
        <Icon name="external" /> {t("Odjavi se")}
      </button>
      {failed && <p role="alert">{t("Odjava nije uspjela. Pokušaj ponovo.")}</p>}
    </div>
  );
}
