"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { accountMenu as sideMenu } from "../../lib/account-navigation";
import {
  type AccountSection,
  accountSectionPath,
  readAccountNavigation,
} from "../../lib/account-return";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { msg } from "../../lib/i18n/translate";
import { memberCardPath } from "../../lib/member-card";
import type { MessageTarget } from "../../lib/messaging";
import type { PersonalProfile } from "../../lib/people";
import { pushFlag, stepScreen } from "../../lib/view-transition";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { useAppAppearance } from "../appearance/AppAppearance";
import { SavedOverview } from "../favorites/SavedOverview";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { PersonalProfileWorkspace } from "../people/PersonalProfileWorkspace";
import { phCar, phCreditCard, phMedal } from "../ph-icons";
import { CommunityRulesPrompt } from "../support/CommunityRulesPrompt";
import { PanelItem, PanelList } from "../ui/Panel";
import { rowStyles, ScreenBar } from "../ui/Rows";
import { AccountAuthorityBoundary } from "./AccountAuthorityBoundary";
import { AccountOverview, AppointmentsToday } from "./AccountOverview";
import { AccountSettings } from "./AccountSettings";
import styles from "./account.module.css";
import { useSignOut } from "./use-sign-out";
import { useWide } from "./use-wide";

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
/** The parts without a bar of their own, as their screens are called on a phone. */
const barTitles: Partial<Record<AccountSection, string>> = {
  profile: msg("Uredi profil"),
  appointments: msg("Moji termini"),
  connections: msg("Prijatelji"),
  saved: msg("Sačuvano"),
};

/** What the side menu of a computer (AccountShell) calls a section; its page carries that name. */
const sideName = (section: AccountSection) =>
  sideMenu.flatMap(({ items }) => items).find(({ id }) => id === section)?.label ?? "";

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
  /** The account has a business (readNavigation). */
  owner?: boolean;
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
  owner = false,
  initialSection = "overview",
  messageTarget,
  invalidMessageTarget = false,
}: AccountDashboardProps) {
  const t = useT();
  const [profile, setProfile] = useState(initial),
    [personal, setPersonal] = useState<PersonalProfile | null>(null);
  const { failed, signOut } = useSignOut(initial.id);
  const wide = useWide();
  const searchParams = useSearchParams();
  const { setAppearance } = useAppAppearance();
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
  const focusNotifications =
    section === "settings" &&
    searchParams?.getAll("prikaz").length === 1 &&
    searchParams.get("prikaz") === "obavijesti";
  const startBusinessCreation =
    section === "businesses" &&
    searchParams?.getAll("novo").length === 1 &&
    searchParams.get("novo") === "1";
  const returnPath = focusNotifications
    ? accountShortcuts.notificationSettings
    : startBusinessCreation
      ? accountShortcuts.newBusiness
      : accountSectionPath(section);
  const barTitle = barTitles[section];
  function changeSection(next: AccountSection) {
    const href = accountSectionPath(next);
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== href)
      window.history.pushState(null, "", href);
  }
  function addBusiness() {
    const href = accountShortcuts.newBusiness;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== href)
      window.history.pushState(null, "", href);
  }
  return (
    <AccountAuthorityBoundary
      expectedAccountId={initial.id}
      expectedRole={initial.role}
      loginHref={`/prijava?nastavi=${encodeURIComponent(returnPath)}`}
      onConfirmed={setProfile}
    >
      {(hasAccess) => (
        <main id="glavni-sadrzaj" className={styles.layout} data-account-pane={section}>
          <section
            id="account-panel"
            className={styles.content}
            data-section={section}
            data-new={startBusinessCreation || undefined}
            data-design="account-panel"
          >
            {/* Beside the side menu a part is called as its item there; without it every part is a
                screen of its own with a way back to "Moj profil" (account.module.css). */}
            {barTitle && <h1 className={styles.deskTitle}>{t(sideName(section))}</h1>}
            {barTitle && (
              <div className={styles.phoneBar}>
                <ScreenBar title={t(barTitle)} backHref="/nalog" backLabel={t("Moj profil")}>
                  {section === "appointments" && <span data-bar-slot="appointments" />}
                  {section === "connections" && (
                    <Link
                      href="/ljudi?prikaz=prijedlozi"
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
            {failed && (
              <p role="alert" className={styles.feedback}>
                {t("Odjava nije uspjela. Pokušaj ponovo.")}
              </p>
            )}
            <AccountPane selected={section === "overview"}>
              <AccountOverview
                accountId={initial.id}
                name={profile.name}
                administrator={profile.role === "owner"}
                inspector={inspector}
                owner={owner}
                profile={personal}
                active={hasAccess && section === "overview"}
                onSection={(next) => stepScreen(pushFlag, () => changeSection(next))}
                onAddBusiness={addBusiness}
                onProfile={setPersonal}
                onLogout={() => void signOut()}
              />
            </AccountPane>
            <AccountPane selected={section === "profile"}>
              {/* On a phone these rows are in "Moj profil"; a computer has them beside their pane. */}
              {wide && (
                <div className={styles.extras}>
                  <PanelList>
                    <PanelItem
                      icon={phCreditCard}
                      title={t("Članska kartica")}
                      href={memberCardPath}
                    />
                    <PanelItem icon={phMedal} title={t("Bedževi")} href="/nalog/bedzevi" />
                  </PanelList>
                </div>
              )}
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
              {wide && (
                <div className={styles.extras}>
                  <PanelList>
                    <PanelItem
                      icon={phCar}
                      title={t("Najam i smještaj")}
                      href="/nalog/moji-zahtjevi"
                    />
                  </PanelList>
                  <AppointmentsToday
                    accountId={initial.id}
                    active={hasAccess && section === "appointments"}
                  />
                </div>
              )}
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
                focusNotifications={focusNotifications}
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
