"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useState } from "react";
import { accountShortcuts as path } from "../../lib/account-shortcuts";
import { type ActivityRow, activityTarget } from "../../lib/activity";
import { inboxShows } from "../../lib/arrivals";
import type { HeaderMenuAccount } from "../../lib/header-access";
import type { NavigationDestination } from "../../lib/header-navigation";
import { msg } from "../../lib/i18n/translate";
import { forgetRememberedArea } from "../../lib/location-area-storage";
import { clearBrowserMessagingRecovery } from "../../lib/messaging-recovery-storage";
import { moderationPaths } from "../../lib/moderation";
import { useAppAppearance } from "../appearance/AppAppearance";
import { Icon } from "../Icon";
import { LanguagePicker } from "../i18n/LanguagePicker";
import { useT } from "../i18n/LocaleProvider";
import { useBanner } from "../ui/Toast";
import { AccountSwitch } from "./AccountSwitch";
import styles from "./account-quick-menu.module.css";
import { useActivityWatch } from "./activity-watch";
import { UnreadDot } from "./UnreadDot";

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

/** Everyday account destinations. Theme, blocked people and help live in settings and the app groups. */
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
      <Link href={path.profile} className={styles.profile} prefetch={false} onClick={close}>
        <span className={styles.avatar} aria-hidden="true">
          {initials || "A"}
        </span>
        <span className={styles.profileText}>
          <span>{t("Moj AhiBizz")}</span>
          <strong>{account.name}</strong>
        </span>
        <Icon name="arrow" />
      </Link>
      <div className={styles.tiles}>
        {link({ href: path.businesses, label: msg("Moje djelatnosti"), icon: "shop" }, styles.tile)}
        {link(
          { href: "/nalog?odjeljak=poruke", label: msg("Poruke"), icon: "message" },
          styles.tile,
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
      </div>
      <div className={styles.publish}>
        {link({ href: path.newBusiness, label: msg("Dodaj djelatnost"), icon: "shop" })}
        {link({
          href: path.manageReels,
          label: msg("Objavi Reel"),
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
  const { resetAppearance } = useAppAppearance();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok || (await response.json()).ok !== true) throw new Error("logout");
      clearBrowserMessagingRecovery(account.id);
      forgetRememberedArea();
      resetAppearance();
      close();
      window.location.assign("/prijava");
    } catch {
      setError(t("Odjava nije uspjela. Pokušaj ponovo."));
      setSaving(false);
    }
  }
  return (
    <div className={styles.preferences}>
      <LanguagePicker className={styles.language} />
      <button
        type="button"
        className={styles.logout}
        disabled={saving}
        onClick={() => void logout()}
      >
        <Icon name="external" /> {t("Odjavi se")}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
