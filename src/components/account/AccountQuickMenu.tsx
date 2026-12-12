"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { accountShortcuts as path } from "../../lib/account-shortcuts";
import { type ActivityRow, activityTarget } from "../../lib/activity";
import { inboxShows } from "../../lib/arrivals";
import type { HeaderMenuAccount } from "../../lib/header-access";
import {
  type NavigationDestination,
  type NavigationMode,
  navigation,
} from "../../lib/header-navigation";
import { msg } from "../../lib/i18n/translate";
import { forgetRememberedArea } from "../../lib/location-area-storage";
import { clearBrowserMessagingRecovery } from "../../lib/messaging-recovery-storage";
import { moderationPaths } from "../../lib/moderation";
import { useOptionalAppAppearance } from "../appearance/AppAppearance";
import { ThemeSwitch } from "../appearance/ThemeSwitch";
import { Icon } from "../Icon";
import { LanguagePicker } from "../i18n/LanguagePicker";
import { useT } from "../i18n/LocaleProvider";
import styles from "../navigation/navigation.module.css";
import { useBanner } from "../ui/Toast";
import { AccountSwitch } from "./AccountSwitch";
import quick from "./account-quick-menu.module.css";
import { useActivityWatch } from "./activity-watch";

type QuickMenuProps = {
  account: HeaderMenuAccount;
  currentHref: string | null;
  close: () => void;
  /** The bar the person is in: a customer's rows, or the business owner's (Airbnb's hosting). */
  mode?: NavigationMode;
};

export function AccountQuickMenu(props: QuickMenuProps) {
  return props.account.administration ? (
    <AdministrationQuickMenu {...props} />
  ) : (
    <PersonalQuickMenu {...props} />
  );
}

/**
 * The account's rows in the computer's profile menu (fifth redesign, Airbnb's web): what the
 * phone's bar carries for the mode the person is in, then the account itself. Notifications are
 * the bell beside the button, so they are not repeated here (docs/DEFINICIJA.md, part 8).
 */
function PersonalQuickMenu({ account, currentHref, close, mode = "user" }: QuickMenuProps) {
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
  function link({ href, label, icon }: NavigationDestination, strong = false) {
    return (
      <Link
        key={href}
        href={href}
        prefetch={false}
        className={styles.menuRow}
        aria-current={currentHref === href ? "page" : undefined}
        data-design="app-menu-item"
        onClick={close}
      >
        <Icon name={icon} />
        <span>{strong ? <strong>{t(label)}</strong> : t(label)}</span>
      </Link>
    );
  }
  const host = mode === "host";
  return (
    <>
      <div className={styles.group}>
        {host ? (
          <>
            {link({ href: path.newBusiness, label: msg("Dodaj djelatnost"), icon: "plus" }, true)}
            {link({ href: path.manageReels, label: msg("Objavi Reel"), icon: "play" })}
            {link({ href: navigation.analytics, label: msg("Analitika"), icon: "chart" })}
          </>
        ) : (
          <>
            {link({ href: navigation.saved, label: msg("Sačuvano"), icon: "heart" }, true)}
            {link({ href: navigation.appointments, label: msg("Termini"), icon: "calendar" }, true)}
            {link({ href: navigation.messages, label: msg("Poruke"), icon: "message" }, true)}
            {link({ href: navigation.account, label: msg("Profil"), icon: "user" }, true)}
          </>
        )}
      </div>
      <div className={styles.group}>
        {!host && link({ href: path.newBusiness, label: msg("Dodaj djelatnost"), icon: "shop" })}
        {inspector &&
          link({ href: moderationPaths.inspection, label: msg("Inspekcija"), icon: "shield" })}
        {link({ href: path.settings, label: msg("Postavke"), icon: "sliders" })}
      </div>
    </>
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
    <div className={styles.group}>
      <h3 dir="auto">{account.name}</h3>
      {rows.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          className={styles.menuRow}
          aria-current={currentHref === href ? "page" : undefined}
          data-design="app-menu-item"
          onClick={close}
        >
          <Icon name={icon} />
          <span>{t(label)}</span>
        </Link>
      ))}
      <AccountSwitch currentId={account.id} buttonClassName={styles.menuRow} />
    </div>
  );
}

/** Language, theme and sign-out close the menu, below the app's groups (Airbnb: "Log out"). */
export function AccountMenuFooter({
  account,
  close,
}: {
  account: HeaderMenuAccount | null;
  close: () => void;
}) {
  const t = useT();
  // The design simulator draws the header without the appearance provider.
  const appearance = useOptionalAppAppearance();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    if (saving || !account) return;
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
      appearance?.resetAppearance();
      close();
      window.location.assign("/prijava");
    } catch {
      setError(t("Odjava nije uspjela. Pokušaj ponovo."));
      setSaving(false);
    }
  }
  return (
    <div className={styles.group}>
      <LanguagePicker className={quick.language} />
      <div className={quick.theme}>
        <span>{t("Izgled")}</span>
        <ThemeSwitch account={account !== null} />
      </div>
      {account && (
        <button
          type="button"
          className={styles.menuRow}
          disabled={saving}
          onClick={() => void logout()}
        >
          <Icon name="logout" />
          <span>{t("Odjavi se")}</span>
        </button>
      )}
      {error && (
        <p className={styles.status} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
