"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  type AccountSection,
  accountSectionPath,
  readAccountNavigation,
} from "../../lib/account-return";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { msg } from "../../lib/i18n/translate";
import { forgetRememberedArea } from "../../lib/location-area-storage";
import type { MessageTarget } from "../../lib/messaging";
import { clearBrowserMessagingRecovery } from "../../lib/messaging-recovery-storage";
import type { PersonalProfile } from "../../lib/people";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { useAppAppearance } from "../appearance/AppAppearance";
import { SavedOverview } from "../favorites/SavedOverview";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { PersonalProfileWorkspace } from "../people/PersonalProfileWorkspace";
import { NotificationInvite } from "../pwa/NotificationInvite";
import { CommunityRulesPrompt } from "../support/CommunityRulesPrompt";
import { rowStyles, ScreenBar } from "../ui/Rows";
import { AccountAuthorityBoundary } from "./AccountAuthorityBoundary";
import { AccountOverview } from "./AccountOverview";
import { AccountSettings, type SettingsView, settingsView } from "./AccountSettings";
import styles from "./account.module.css";
import { BusinessToday } from "./BusinessToday";
import screen from "./screen.module.css";

function PaneHeading({ label }: { label: string }) {
  const t = useT();
  return (
    <h2 className={styles.paneHeading} aria-busy="true">
      {t(label)}
    </h2>
  );
}
const paneHeading = (label: string) => <PaneHeading label={label} />;
const OwnerCalendarPanel = dynamic(() =>
  import("./OwnerCalendarPanel").then((m) => m.OwnerCalendarPanel),
);
const BusinessManager = dynamic(
  () => import("../directory/BusinessManager").then((m) => m.BusinessManager),
  { loading: () => paneHeading(msg("Djelatnosti")) },
);
const MessagingInbox = dynamic(
  () => import("../messaging/MessagingInbox").then((m) => m.MessagingInbox),
  { loading: () => paneHeading(msg("Poruke")) },
);
const CustomerAppointments = dynamic(
  () => import("../booking/CustomerAppointments").then((m) => m.CustomerAppointments),
  { loading: () => paneHeading(msg("Moji termini")) },
);
const ConnectionsPanel = dynamic(
  () => import("../connections/ConnectionsPanel").then((m) => m.ConnectionsPanel),
  { loading: () => paneHeading(msg("Prijatelji")) },
);
const accountMenu = [
  { id: "overview", label: msg("Pregled"), icon: "home", primary: true },
  { id: "businesses", label: msg("Djelatnosti"), icon: "shop", primary: true },
  { id: "messages", label: msg("Poruke"), icon: "message", primary: true },
  { id: "profile", label: msg("Moj profil"), icon: "user", group: msg("Lični nalog") },
  { id: "appointments", label: msg("Moji termini"), icon: "calendar", group: msg("Lični nalog") },
  { id: "connections", label: msg("Prijatelji"), icon: "people", group: msg("Lični nalog") },
  { id: "saved", label: msg("Sačuvano"), icon: "heart", group: msg("Lični nalog") },
  { id: "settings", label: msg("Postavke"), icon: "sliders", group: msg("Lični nalog") },
] as {
  id: AccountSection;
  label: string;
  icon: IconName;
  primary?: boolean;
  digital?: boolean;
  group?: "Lični nalog" | "Poslovanje";
}[];

// Mount a workspace on first visit, then keep drafts and pending commands across pane switches.
function AccountPane({ selected, children }: { selected: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(selected);
  useEffect(() => {
    if (selected) setVisited(true);
  }, [selected]);
  if (!visited && !selected) return null;
  return <div hidden={!selected}>{children}</div>;
}

type AccountDashboardProps = {
  initial: SafeAccountProfile;
  /**
   * The separate "AhiBizz administracija" account (owner, 2026-12-03): only the settings of its
   * own account, beside the administration; no personal profile, messages or businesses.
   */
  administration?: boolean;
  /** The mark "Inspektor", read by the server with the account. */
  inspector?: boolean;
  initialSection?: AccountSection;
  messageTarget?: MessageTarget;
  invalidMessageTarget?: boolean;
};
export function AccountDashboard(props: AccountDashboardProps) {
  return <AccountWorkspace key={`${props.initial.id}:${props.initial.role}`} {...props} />;
}
function AccountWorkspace({
  initial,
  administration = false,
  inspector = false,
  initialSection = "overview",
  messageTarget,
  invalidMessageTarget = false,
}: AccountDashboardProps) {
  const t = useT();
  const [profile, setProfile] = useState(initial),
    [personal, setPersonal] = useState<PersonalProfile | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const searchParams = useSearchParams();
  const { setAppearance, resetAppearance } = useAppAppearance();
  useEffect(() => {
    if (initial.id) setAppearance(initial.appearance);
  }, [initial.id, initial.appearance, setAppearance]);
  const query = searchParams?.toString();
  const view = useMemo<ReturnType<typeof readAccountNavigation>>(
    () =>
      query === undefined
        ? { section: initialSection, messageTarget, invalidMessageTarget }
        : readAccountNavigation(new URLSearchParams(query)),
    [query, initialSection, messageTarget, invalidMessageTarget],
  );
  const section = view.section;
  // `/nalog` is Profil; `/nalog?odjeljak=pregled` is the business owner's Danas (DEFINICIJA, 8).
  const today =
    section === "overview" &&
    searchParams?.getAll("odjeljak").length === 1 &&
    searchParams.get("odjeljak") === "pregled";
  const prikaz = searchParams?.getAll("prikaz").length === 1 ? searchParams.get("prikaz") : null;
  const settingsScreen: SettingsView = section === "settings" ? settingsView(prikaz) : "list";
  const focusNotifications = settingsScreen === "notifications";
  const startBusinessCreation =
    section === "businesses" &&
    searchParams?.getAll("novo").length === 1 &&
    searchParams.get("novo") === "1";
  const returnPath = focusNotifications
    ? accountShortcuts.notificationSettings
    : startBusinessCreation
      ? accountShortcuts.newBusiness
      : section === "overview" && !today
        ? "/nalog"
        : accountSectionPath(section);
  const menu = administration
    ? accountMenu
        .filter((item) => item.id === "settings")
        .map((item) => ({ ...item, primary: true, group: undefined }))
    : accountMenu.filter((item) => !IS_PLAY_EDITION || !item.digital);
  const current = menu.find((item) => item.id === section);
  function go(href: string) {
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== href)
      window.history.pushState(null, "", href);
    setError("");
    window.scrollTo({ top: 0 });
  }
  function changeSection(next: AccountSection) {
    go(next === "overview" ? "/nalog" : accountSectionPath(next));
  }
  function addBusiness() {
    go(accountShortcuts.newBusiness);
  }
  async function logout() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) {
        setError(t("Odjava nije uspjela. Pokušaj ponovo."));
        return;
      }
      clearBrowserMessagingRecovery(initial.id);
      forgetRememberedArea();
      resetAppearance();
      window.location.assign("/prijava");
    } catch {
      setError(t("Odjava nije uspjela. Pokušaj ponovo."));
    } finally {
      setBusy(false);
    }
  }
  // Termini and Sačuvano are roots of the bar: a large title, no way back (DEFINICIJA, part 8).
  const rootPane = section === "appointments" || section === "saved";
  const barPane = section === "profile" || section === "connections";
  return (
    <AccountAuthorityBoundary
      expectedAccountId={initial.id}
      expectedRole={initial.role}
      loginHref={`/prijava?nastavi=${encodeURIComponent(returnPath)}`}
      onConfirmed={setProfile}
    >
      {(hasAccess) => (
        <main
          id="glavni-sadrzaj"
          className={styles.shell}
          data-account-pane={today ? "today" : section}
        >
          <section
            id="account-panel"
            className={styles.content}
            data-section={section}
            data-design="account-panel"
          >
            {current && rootPane && (
              <div className={screen.rootHead} data-root-screen={section}>
                <h1 className={screen.big}>{t(current.label)}</h1>
              </div>
            )}
            {current && barPane && (
              // On a computer the bar's title stays the page's heading; the way back is the header.
              <div className={styles.phoneBar}>
                <ScreenBar
                  title={section === "profile" ? t("Lični podaci") : t(current.label)}
                  backHref="/nalog"
                  backLabel={t("Profil")}
                >
                  {section === "connections" && (
                    <Link
                      href="/ljudi"
                      className={rowStyles.barAction}
                      aria-label={t("Pronađi ljude")}
                      prefetch={false}
                    >
                      <Icon name="search" />
                    </Link>
                  )}
                </ScreenBar>
              </div>
            )}
            {IS_PLAY_EDITION &&
              hasAccess &&
              ["profile", "businesses", "messages"].includes(section) && (
                <CommunityRulesPrompt key={initial.id} actor={initial.id} />
              )}
            {/* Once per device, and not on the screen that holds the switch itself. */}
            {hasAccess && !focusNotifications && <NotificationInvite actor={initial.id} />}
            {error && (
              <p role="alert" className={styles.feedback}>
                {error}
              </p>
            )}
            <AccountPane selected={section === "overview" && !today}>
              <AccountOverview
                accountId={initial.id}
                name={profile.name}
                administrator={profile.role === "owner"}
                inspector={inspector}
                profile={personal}
                active={hasAccess && section === "overview" && !today}
                onSection={changeSection}
                onAddBusiness={addBusiness}
                onProfile={setPersonal}
                onLogout={() => void logout()}
                leaving={busy}
              />
            </AccountPane>
            <AccountPane selected={today}>
              <BusinessToday
                key={initial.id}
                accountId={initial.id}
                active={hasAccess && today}
                onAddBusiness={addBusiness}
              />
            </AccountPane>
            <AccountPane selected={section === "profile"}>
              <PersonalProfileWorkspace
                active={hasAccess && section === "profile"}
                expectedAccountId={initial.id}
                onAccessDenied={() => setPersonal(null)}
                onProfileChanged={(next) => {
                  setPersonal(next);
                  setProfile((current) => ({ ...current, name: next.name }));
                }}
                onBusinesses={() => changeSection("businesses")}
                editOnly
                onDone={() => changeSection("overview")}
              />
            </AccountPane>
            <AccountPane selected={section === "businesses"}>
              <div hidden={Boolean(view.calendarTarget)}>
                <BusinessManager
                  active={hasAccess && section === "businesses" && !view.calendarTarget}
                  startCreation={startBusinessCreation}
                  isOwner={profile.role === "owner"}
                  expectedAccountId={initial.id}
                />
              </div>
              {hasAccess && section === "businesses" && view.calendarTarget && (
                <OwnerCalendarPanel
                  key={`${view.calendarTarget.businessId}:${view.calendarTarget.kind}:${view.calendarTarget.day ?? ""}`}
                  target={view.calendarTarget}
                  accountId={initial.id}
                  onBack={() => changeSection("businesses")}
                />
              )}
            </AccountPane>
            <AccountPane selected={section === "appointments"}>
              <CustomerAppointments
                heading={false}
                active={hasAccess && section === "appointments"}
                initialView={
                  searchParams?.get("prikaz") === "historija" &&
                  searchParams.getAll("prikaz").length === 1
                    ? "history"
                    : "upcoming"
                }
                expectedAccountId={initial.id}
              />
            </AccountPane>
            <AccountPane selected={section === "saved"}>
              <SavedOverview
                active={hasAccess && section === "saved"}
                expectedAccountId={initial.id}
              />
            </AccountPane>
            <AccountPane selected={section === "connections"}>
              <ConnectionsPanel
                inAccount
                active={hasAccess && section === "connections"}
                expectedAccountId={initial.id}
              />
            </AccountPane>
            <AccountPane selected={section === "messages"}>
              {view.invalidMessageTarget && (
                <p role="alert" className={styles.feedback}>
                  {t("Link za razgovor nije ispravan.")}
                </p>
              )}
              <MessagingInbox
                active={hasAccess && section === "messages"}
                initialTarget={view.messageTarget}
                initialBusinessThread={view.businessThread}
                expectedAccountId={initial.id}
              />
            </AccountPane>
            <AccountPane selected={section === "settings"}>
              <AccountSettings
                key={initial.id}
                initial={initial}
                active={hasAccess && section === "settings"}
                view={settingsScreen}
                onLogout={() => void logout()}
                administration={administration}
                verified={personal ? personal.verified : null}
                onConfirmed={(next) =>
                  setProfile((current) => ({
                    ...current,
                    locale: next.locale,
                    appearance: next.appearance,
                  }))
                }
              />
            </AccountPane>
          </section>
        </main>
      )}
    </AccountAuthorityBoundary>
  );
}
