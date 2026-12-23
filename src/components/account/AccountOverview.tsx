"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import {
  type AccountOverviewFacts,
  overviewHomePath,
  readOverview,
} from "../../lib/account-overview";
import { type AccountSection, accountNotificationsPath } from "../../lib/account-return";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { placeGroups } from "../../lib/app-menu";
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
import { type PersonalProfile, profileImageUrl, profileInitials } from "../../lib/people";
import { readPersonalProfile } from "../../lib/people-client";
import { marketingPath, socialPostsOffered } from "../../lib/social-posts";
import { creditsPath, sponsoredPath } from "../../lib/sponsored";
import { getSupportConfig } from "../../lib/support";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { ProfileTierCard } from "../membership/ProfileTierCard";
import { personalProfileImage } from "../people/PersonalProfileCard";
import { useOptionalAppPwa } from "../pwa/AppPwa";
import { CountUp } from "../ui/CountUp";
import { Row, RowGroup, RowPill, rowStyles } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { AccountHome } from "./AccountHome";
import { AccountSwitch } from "./AccountSwitch";
import { BusinessToday } from "./BusinessToday";
import { NextAppointmentCard } from "./NextAppointmentCard";
import { OwnerProfile } from "./OwnerProfile";
import styles from "./overview.module.css";
import { UnreadDot } from "./UnreadDot";
import { useWide } from "./use-wide";

const overviewPath = "/api/account/overview";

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
  owner = false,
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
  /** The account has a business, read by the server: its profile is drawn at the first paint. */
  owner?: boolean;
  /** The profile the account area already holds, for example after an edit in its own pane. */
  profile?: PersonalProfile | null;
  active: boolean;
  onSection: (section: AccountSection) => void;
  onAddBusiness: () => void;
  onProfile?: (profile: PersonalProfile) => void;
  onLogout?: () => void;
}) {
  // Until the browser has said its width, both are drawn and the css shows the right one.
  const wide = useWide();
  const { result, error, retry } = useAccountRead(
    wide ? overviewHomePath : overviewPath,
    accountId,
    active && wide !== null,
    readOverview,
  );
  const own = useAccountRead("/api/people/me", accountId, active && !profile, readOwnProfile);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the parent callback is not part of the read.
  useEffect(() => {
    if (own.result) onProfile?.(own.result);
  }, [own.result]);
  const failure = error ? <ReadError retry={retry} /> : null;
  if (result ? result.businesses > 0 : owner)
    return (
      <OwnerProfile
        accountId={accountId}
        name={name}
        facts={result}
        profile={profile ?? own.result}
        administrator={administrator}
        inspector={inspector && !administrator}
        active={active}
        error={failure}
        onSection={onSection}
        onAddBusiness={onAddBusiness}
        onLogout={onLogout}
      />
    );
  return (
    <>
      {wide !== false && (
        <div className={styles.wide}>
          <AccountHome accountId={accountId} name={name} facts={result} error={failure} />
        </div>
      )}
      {!wide && (
        <div className={styles.narrow}>
          <AccountSummary
            facts={result}
            name={name}
            administrator={administrator}
            inspector={inspector && !administrator}
            profile={profile ?? own.result}
            onSection={onSection}
            onAddBusiness={onAddBusiness}
            onLogout={onLogout}
            error={failure}
          />
        </div>
      )}
    </>
  );
}

/** On a computer the hub's cards about appointments stand in "Termini i rezervacije". */
export function AppointmentsToday({ accountId, active }: { accountId: string; active: boolean }) {
  const { result } = useAccountRead(overviewPath, accountId, active, readOverview);
  return (
    <>
      <BusinessToday key={accountId} accountId={accountId} active={active} />
      {result?.nextAppointment && <NextAppointmentCard row={result.nextAppointment} />}
    </>
  );
}

const stateLabel = {
  draft: msg("Nacrt"),
  pending: msg("Na pregledu"),
  published: msg("Objavljeno"),
} as const;
const statePill = { draft: "off", pending: "wait", published: "ok" } as const;

/**
 * "Moj profil", the member's one hub (drawing "Meni prijedlog", 2026-12-15; docs/DEFINICIJA.md
 * §8): the card, the next appointment, "Moje djelatnosti", then Moj AhiBizz, Poslovanje (only
 * with a business), Članarina, Uloge (only when the account has one), the places outside the
 * account, Nalog, and signing out in red at the end. Poruke are in the dock; deleting the
 * account is in Postavke.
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
  const incomplete = facts?.businessList.filter((business) => business.gaps) ?? [];
  // The places outside the account (lib/app-menu.ts): a member has no menu of her own.
  const places = placeGroups({
    installed,
    playEdition: IS_PLAY_EDITION,
    supportAvailable: getSupportConfig() !== null,
  });
  const hasBusiness = (facts?.businesses ?? 0) > 0;
  const founder = profile?.platformFounder === true;
  // Basic's free months, said only while this account has them (lib/packages.ts, PROIZVOD).
  const freeBasic = facts?.package === "basic" && Boolean(facts.freeUntil);
  const roles = inspector || administrator || founder;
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
        {facts === null && !error ? (
          // Until the account's facts arrive, say so: never "Objavi djelatnost" to an owner.
          <Row title={t("Učitavanje…")} />
        ) : hasBusiness ? (
          <>
            <Row
              icon="shop"
              title={t("Moje djelatnosti")}
              value={
                facts?.businessLimit
                  ? t("{count} od {limit}", {
                      count: facts.businesses,
                      limit: facts.businessLimit,
                    })
                  : numbers.format(facts?.businesses ?? 0)
              }
              onClick={() => onSection("businesses")}
            />
            {facts?.businessList.map((business) => (
              <Row
                key={business.id}
                title={<span dir="auto">{business.title}</span>}
                onClick={() => onSection("businesses")}
                end={
                  <RowPill kind={statePill[business.status]}>
                    {t(stateLabel[business.status])}
                  </RowPill>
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
          </>
        ) : (
          <Row
            icon="plus"
            title={t("Objavi djelatnost")}
            sub={freeBasic ? t("Besplatno 12 mjeseci uz Basic") : undefined}
            onClick={onAddBusiness}
          />
        )}
      </RowGroup>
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
        <RowGroup title={t("Moj AhiBizz")}>
          <Row icon="calendar" title={t("Termini")} onClick={() => onSection("appointments")} />
          <Row icon="car" title={t("Najam i smještaj")} href="/nalog/moji-zahtjevi" />
          <Row icon="heart" title={t("Sačuvano")} onClick={() => onSection("saved")} />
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
          <Row
            icon="bell"
            title={t("Obavijesti")}
            href={accountNotificationsPath}
            value={<UnreadDot />}
          />
          <Row icon="star" title={t("Bedževi")} href="/nalog/bedzevi" />
        </RowGroup>
        {hasBusiness && (
          <RowGroup title={t("Poslovanje")}>
            <Row icon="play" title={t("Moji reels")} href={accountShortcuts.manageReels} />
            {facts && (
              // The numbers of the last 30 days open "Analitika".
              <Row
                icon="chart"
                title={t("Analitika")}
                sub={t("Pregledi profila · 30 dana")}
                value={
                  <CountUp value={facts.profileViews ?? 0} format={(n) => numbers.format(n)} />
                }
                href="/nalog/analitika"
              />
            )}
            {socialPostsOffered && facts?.package && (
              <Row icon="share" title={t("Marketing")} href={marketingPath} />
            )}
            {facts?.sponsored ? (
              <Row icon="layers" title={t("Sponzorisano")} href={sponsoredPath} />
            ) : (
              <Row
                icon="layers"
                title={t("Sponzorisano")}
                end={<RowPill kind="off">{t("Uskoro")}</RowPill>}
              />
            )}
          </RowGroup>
        )}
        {(facts?.billing || facts?.sponsored) && (
          <RowGroup title={t("Članarina")}>
            {facts.billing && (
              <Row
                icon="card"
                title={t("Moja članarina")}
                value={facts.package ? packageName(facts.package) : undefined}
                href={membershipPath}
              />
            )}
            {facts.sponsored && (
              <Row
                icon="doc"
                title={t("Ahi krediti")}
                value={
                  facts.credits === "unlimited"
                    ? "∞"
                    : facts.credits !== undefined
                      ? numbers.format(facts.credits)
                      : undefined
                }
                href={creditsPath}
              />
            )}
          </RowGroup>
        )}
        {roles && (
          <RowGroup title={t("Uloge")}>
            {inspector && (
              <Row icon="shield" title={t("Inspekcija")} href={moderationPaths.inspection} />
            )}
            {administrator ? (
              <>
                <Row icon="shield" title={t("Administracija")} href="/administracija" />
                <Row
                  icon="swap"
                  title={t("Ko vodi administraciju")}
                  href="/administracija/odvojena"
                />
              </>
            ) : (
              founder && (
                <Row
                  icon="shield"
                  title={t("Ulaz u administraciju")}
                  href="/prijava?administracija=1"
                />
              )
            )}
          </RowGroup>
        )}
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
        <RowGroup title={t("Nalog")}>
          <Row icon="sliders" title={t("Postavke")} onClick={() => onSection("settings")} />
          {facts && <AccountSwitch currentId={facts.accountId} />}
        </RowGroup>
      </nav>
      {onLogout && (
        <RowGroup>
          <Row icon="logout" tone="danger" title={t("Odjava")} onClick={onLogout} end={false} />
        </RowGroup>
      )}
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
