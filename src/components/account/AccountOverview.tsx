"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { type AccountOverviewFacts, readOverview } from "../../lib/account-overview";
import { type AccountSection, accountNotificationsPath } from "../../lib/account-return";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { appMenuGroups } from "../../lib/app-menu";
import { localDate } from "../../lib/display-date";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { msg } from "../../lib/i18n/translate";
import { memberCardPath } from "../../lib/member-card";
import { moderationPaths } from "../../lib/moderation";
import {
  membershipLapsedText,
  membershipPath,
  packageFullText,
  packageName,
} from "../../lib/packages";
import { type PersonalProfile, profileImageUrl } from "../../lib/people";
import { readPersonalProfile } from "../../lib/people-client";
import { marketingPath } from "../../lib/social-posts";
import { sponsoredPath } from "../../lib/sponsored";
import { getSupportConfig } from "../../lib/support";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { ProfileTierCard } from "../membership/ProfileTierCard";
import { personalProfileImage, profileInitials } from "../people/PersonalProfileCard";
import { useOptionalAppPwa } from "../pwa/AppPwa";
import { CountUp } from "../ui/CountUp";
import { Row, RowGroup, RowPill, rowStyles } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { AccountSwitch } from "./AccountSwitch";
import { BusinessToday } from "./BusinessToday";
import { NextAppointmentCard } from "./NextAppointmentCard";
import styles from "./overview.module.css";

function useAccountRead<T>(
  path: string,
  expectedId: string,
  active: boolean,
  read: (body: unknown, id: string) => T,
) {
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: explicit retries repeat the same authenticated read.
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setError(false);
    async function load() {
      try {
        const response = await fetch(path, {
          cache: "no-store",
          credentials: "same-origin",
          redirect: "error",
          mode: "same-origin",
          headers: { "X-AhiBizz-Account-ID": expectedId },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Unavailable");
        const next = read(await response.json(), expectedId);
        if (!controller.signal.aborted) setResult(next);
      } catch {
        if (!controller.signal.aborted) {
          setResult(null);
          setError(true);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [expectedId, active, path, read, refresh]);
  return { result, error, retry: () => setRefresh((value) => value + 1) };
}

/** The signed-in person's own profile; a profile of any other account is refused. */
function readOwnProfile(body: unknown, expectedId: string): PersonalProfile {
  if (!body || typeof body !== "object" || !("profile" in body))
    throw new Error("Invalid personal profile");
  const profile = readPersonalProfile(body.profile);
  if (profile.id !== expectedId) throw new Error("Invalid personal profile");
  return profile;
}

function ReadError({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  return (
    <p role="status" className={styles.failure}>
      {t("Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.")}{" "}
      <button type="button" onClick={retry}>
        {t("Pokušaj ponovo")}
      </button>
    </p>
  );
}

export function AccountOverview({
  accountId,
  name,
  administrator = false,
  inspector = false,
  profile,
  active,
  onSection,
  onAddBusiness,
  onProfile,
  onLogout,
}: {
  accountId: string;
  name: string;
  administrator?: boolean;
  /** The mark "Inspektor", read by the server with the account. */
  inspector?: boolean;
  /** The profile the account area already holds, for example after an edit in its own pane. */
  profile?: PersonalProfile | null;
  active: boolean;
  onSection: (section: AccountSection) => void;
  onAddBusiness: () => void;
  onProfile?: (profile: PersonalProfile) => void;
  onLogout?: () => void;
}) {
  const { result, error, retry } = useAccountRead(
    "/api/account/overview",
    accountId,
    active,
    readOverview,
  );
  const own = useAccountRead("/api/people/me", accountId, active && !profile, readOwnProfile);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the parent callback is not part of the read.
  useEffect(() => {
    if (own.result) onProfile?.(own.result);
  }, [own.result]);
  return (
    <AccountSummary
      facts={result}
      name={name}
      administrator={administrator}
      inspector={inspector && !administrator}
      profile={profile ?? own.result}
      onSection={onSection}
      onAddBusiness={onAddBusiness}
      onLogout={onLogout}
      error={error ? <ReadError retry={retry} /> : null}
    >
      {result && result.businesses > 0 && (
        <BusinessToday key={accountId} accountId={accountId} active={active} />
      )}
    </AccountSummary>
  );
}

const stateLabel = {
  draft: msg("Nacrt"),
  pending: msg("Na pregledu"),
  published: msg("Objavljeno"),
} as const;
const statePill = { draft: "off", pending: "wait", published: "ok" } as const;

/**
 * "Moj profil", the first screen after sign-in, as drawn (canvas App, MOJ PROFIL, 2026-12-14): the
 * large title with "Uredi", the membership card, "Moje djelatnosti" with "Objavi" (publishing
 * moved here from the dock), then the places of the account in grouped lists, and at the end
 * deleting the account and signing out in red.
 */
export function AccountSummary({
  facts,
  name,
  administrator = false,
  inspector = false,
  profile,
  onSection,
  onAddBusiness,
  onLogout,
  error,
  children,
}: {
  facts: AccountOverviewFacts | null;
  name: string;
  administrator?: boolean;
  /** The account carries the mark "Inspektor": its tasks get a row. */
  inspector?: boolean;
  profile?: PersonalProfile | null;
  onSection: (section: AccountSection) => void;
  onAddBusiness: () => void;
  onLogout?: () => void;
  error?: ReactNode;
  children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const installed = useOptionalAppPwa()?.installed ?? true;
  const [publishing, setPublishing] = useState(false);
  const numbers = new Intl.NumberFormat("de-DE");
  const displayName = profile?.name ?? name;
  const photo = profile ? personalProfileImage(profileImageUrl(profile, "photo")) : null;
  const full =
    facts !== null && facts.businessLimit !== null && facts.businesses >= facts.businessLimit;
  const unread = facts?.unreadThreads ?? 0;
  const incomplete = facts?.businessList.filter((business) => business.gaps) ?? [];
  // The places outside the account, as in the menu (lib/app-menu.ts), drawn on the profile.
  const places = appMenuGroups(administrator ? "owner" : "member", {
    installed,
    playEdition: IS_PLAY_EDITION,
    supportAvailable: getSupportConfig() !== null,
    inspector,
  }).filter((group) => ["ahibizz", "admin", "help"].includes(group.id));
  return (
    <div className={styles.profile} data-design="account-summary">
      <header className={rowStyles.bar}>
        <span className={rowStyles.small} aria-hidden="true">
          {t("Moj profil")}
        </span>
        <button
          type="button"
          className={styles.barEdit}
          aria-label={t("Uredi profil")}
          onClick={() => onSection("profile")}
        >
          {t("Uredi")}
        </button>
      </header>
      <h1 className={rowStyles.large}>{t("Moj profil")}</h1>
      <div className={styles.card}>
        <ProfileTierCard
          tier={facts?.package ?? null}
          name={displayName}
          photo={photo}
          initials={profileInitials(displayName)}
          verified={profile?.verified ?? false}
          founder={profile?.platformFounder ?? false}
          sinceYear={facts ? new Date(facts.joinedAt).getFullYear() : null}
          memberNumber={facts?.memberNumber}
          cardHref={memberCardPath}
          onEdit={() => onSection("profile")}
        />
      </div>
      {facts?.freeUntil && (
        <p className={rowStyles.footnote}>
          {t("Članarina")} {packageName(facts.package ?? "basic")} {t("besplatno do")}{" "}
          <time dateTime={facts.freeUntil}>{localDate(facts.freeUntil, locale)}</time>
        </p>
      )}
      {error}
      {facts?.nextAppointment && (
        <div className={styles.card}>
          <NextAppointmentCard row={facts.nextAppointment} open={() => onSection("appointments")} />
        </div>
      )}
      <RowGroup title={t("Moje djelatnosti")}>
        <Row
          icon="shop"
          title={t("Moje djelatnosti")}
          value={
            facts
              ? facts.businesses === 0
                ? t("Nema još")
                : facts.businessLimit
                  ? t("{count} od {limit}", { count: facts.businesses, limit: facts.businessLimit })
                  : numbers.format(facts.businesses)
              : undefined
          }
          onClick={() => onSection("businesses")}
        />
        {facts?.businessList.map((business) => (
          <Row
            key={business.id}
            title={<span dir="auto">{business.title}</span>}
            onClick={() => onSection("businesses")}
            end={
              <RowPill kind={statePill[business.status]}>{t(stateLabel[business.status])}</RowPill>
            }
          />
        ))}
        {facts && facts.businesses > facts.businessList.length && (
          <Row title={t("Sve djelatnosti")} onClick={() => onSection("businesses")} />
        )}
        <button
          type="button"
          className={`${rowStyles.row} ${styles.publish}`}
          data-two=""
          onClick={() => setPublishing(true)}
        >
          <Icon name="plus" className={rowStyles.icon} />
          <span className={rowStyles.text}>
            <span className={rowStyles.title}>{t("Objavi")}</span>
            <span className={rowStyles.sub}>{t("Nova djelatnost ili novi reel")}</span>
          </span>
        </button>
      </RowGroup>
      {facts && facts.businesses === 0 && (
        <p className={rowStyles.footnote}>
          {t("Još nemaš djelatnost. Dodaj je da te ljudi pronađu u pretrazi.")}
        </p>
      )}
      {incomplete.length === 1 && (
        <p className={rowStyles.footnote}>
          {t("Djelatnost {title} još nije potpuna. Otvori je i dopuni što nedostaje.", {
            title: `„${incomplete[0]?.title}“`,
          })}
        </p>
      )}
      {/* Several at once read as one line, not a wall of notes (screen map, 2026-12-07). */}
      {incomplete.length > 1 && (
        <p className={rowStyles.footnote}>
          {t("Nepotpune djelatnosti: {count}. Otvori svaku i dopuni što nedostaje.", {
            count: incomplete.length,
          })}{" "}
          <button type="button" className={styles.inline} onClick={() => onSection("businesses")}>
            {t("Dopuni")}
          </button>
        </p>
      )}
      {facts?.membershipLapsed ? (
        <p className={rowStyles.footnote}>
          {t(membershipLapsedText)}{" "}
          <Link href={membershipPath} prefetch={false} className={styles.inline}>
            {t("Moja članarina")}
          </Link>
        </p>
      ) : (
        full && <p className={rowStyles.footnote}>{t(packageFullText)}</p>
      )}
      {children}
      <nav aria-label={t("Moj profil")}>
        <RowGroup title={t("Nalog")}>
          <Row icon="sliders" title={t("Postavke")} onClick={() => onSection("settings")} />
          <Row icon="bell" title={t("Obavijesti")} href={accountNotificationsPath} />
          <Row
            icon="message"
            title={t("Poruke")}
            onClick={() => onSection("messages")}
            end={
              unread > 0 ? (
                <span className={rowStyles.count}>
                  <span className={styles.srOnly}>{t("Nepročitani razgovori")} </span>
                  {unread}
                </span>
              ) : undefined
            }
          />
          <Row
            icon="people"
            title={t("Prijatelji")}
            value={
              typeof facts?.friends === "number" ? (
                <CountUp value={facts.friends} format={(n) => numbers.format(n)} />
              ) : undefined
            }
            onClick={() => onSection("connections")}
          />
          <Row icon="heart" title={t("Sačuvano")} onClick={() => onSection("saved")} />
          <Row icon="calendar" title={t("Termini")} onClick={() => onSection("appointments")} />
          <Row icon="star" title={t("Bedževi")} href="/nalog/bedzevi" />
          {facts?.billing && (
            <Row
              icon="doc"
              title={t("Moja članarina")}
              value={facts.package ? packageName(facts.package) : undefined}
              href={membershipPath}
            />
          )}
          {facts && <AccountSwitch currentId={facts.accountId} />}
          {profile?.platformFounder && !administrator && (
            <Row
              icon="shield"
              title={t("Ulaz u administraciju")}
              href="/prijava?administracija=1"
            />
          )}
        </RowGroup>
        <RowGroup title={t("Poslovanje")}>
          <Row icon="play" title={t("Moji reelovi")} href={accountShortcuts.manageReels} />
          {facts && (
            // The numbers of the last 30 days open "Analitika".
            <Row
              icon="chart"
              title={t("Analitika")}
              sub={t("Pregledi profila · 30 dana")}
              value={<CountUp value={facts.profileViews ?? 0} format={(n) => numbers.format(n)} />}
              href="/nalog/analitika"
            />
          )}
          {facts?.package && <Row icon="share" title={t("Marketing")} href={marketingPath} />}
          {facts?.sponsored ? (
            <Row
              icon="layers"
              title={t("Sponzorisano")}
              href={sponsoredPath}
              value={
                facts.credits === "unlimited"
                  ? "∞"
                  : facts.credits !== undefined
                    ? t("{count} kredita", { count: numbers.format(facts.credits) })
                    : undefined
              }
            />
          ) : (
            <Row
              icon="layers"
              title={t("Sponzorisano")}
              end={<RowPill kind="off">{t("Uskoro")}</RowPill>}
            />
          )}
          {inspector && (
            <Row icon="shield" title={t("Inspekcija")} href={moderationPaths.inspection} />
          )}
        </RowGroup>
        {places.map((group) => (
          <RowGroup key={group.id} title={t(group.title)}>
            {group.rows.map((row) =>
              row.href ? (
                <Row key={row.label} icon={row.icon} title={t(row.label)} href={row.href} />
              ) : (
                <Row
                  key={row.label}
                  icon={row.icon}
                  title={t(row.label)}
                  end={<RowPill kind="off">{t("Uskoro")}</RowPill>}
                />
              ),
            )}
          </RowGroup>
        ))}
      </nav>
      <RowGroup>
        <Row
          icon="trash"
          tone="danger"
          title={t("Brisanje naloga")}
          href="/brisanje-naloga"
          end={false}
        />
        {onLogout && (
          <Row icon="logout" tone="danger" title={t("Odjava")} onClick={onLogout} end={false} />
        )}
      </RowGroup>
      <Sheet
        open={publishing}
        onClose={() => setPublishing(false)}
        title={t("Objavi")}
        closeLabel={t("Zatvori")}
      >
        <div className={rowStyles.card}>
          {!full && (
            <Row
              icon="shop"
              title={t("Dodaj djelatnost")}
              onClick={() => {
                setPublishing(false);
                onAddBusiness();
              }}
            />
          )}
          <Row icon="play" title={t("Novi reel")} href={accountShortcuts.manageReels} />
        </div>
      </Sheet>
    </div>
  );
}
