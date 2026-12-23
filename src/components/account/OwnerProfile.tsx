"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { agoText, waitingText } from "../../lib/account-home";
import type { AccountOverviewFacts } from "../../lib/account-overview";
import { type AccountSection, accountNotificationsPath } from "../../lib/account-return";
import { placeGroups } from "../../lib/app-menu";
import { businessMediaUrl } from "../../lib/business-media";
import { directoryActorRequest } from "../../lib/directory-client";
import { localDate } from "../../lib/display-date";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { formatMemberNumber, memberCardPath } from "../../lib/member-card";
import { moderationPaths } from "../../lib/moderation";
import { localNumber } from "../../lib/number-format";
import { ownBusinessState } from "../../lib/own-businesses";
import {
  membershipLapsedText,
  membershipPath,
  packageFullText,
  packageName,
} from "../../lib/packages";
import { type PersonalProfile, profileImageUrl, profileInitials } from "../../lib/people";
import { sizedBusinessImage } from "../../lib/public-business";
import { marketingPath, socialPostsOffered } from "../../lib/social-posts";
import { creditsPath } from "../../lib/sponsored";
import { getSupportConfig } from "../../lib/support";
import type { DirectoryBusiness } from "../../server/directory/types";
import { LogoPattern } from "../brand/LogoPattern";
import { BusinessOpenStatus } from "../directory/BusinessDetails";
import { ShareButton } from "../directory/ShareButton";
import { useI18n } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { personalProfileImage } from "../people/PersonalProfileCard";
import { phFullCrownSimple, phFullStar, phFullStorefront } from "../ph-full-icons";
import {
  phBell,
  phCalendarBlank,
  phCar,
  phCreditCard,
  phGearSix,
  phHeart,
  phMedal,
  phMegaphone,
  phPlus,
  phShieldCheck,
  phStorefront,
  phSwap,
  phUser,
  phUsers,
} from "../ph-icons";
import { useOptionalAppPwa } from "../pwa/AppPwa";
import { PanelGroup, PanelItem, PanelList, Ph, panel } from "../ui/Panel";
import { Row, RowGroup, RowPill } from "../ui/Rows";
import { VerificationBadge } from "../VerificationBadge";
import { AccountSwitch } from "./AccountSwitch";
import { BusinessToday } from "./BusinessToday";
import { NextAppointmentCard } from "./NextAppointmentCard";
import styles from "./owner-profile.module.css";
import { type ProfileTab, ProfileTabs } from "./ProfileTabs";
import { ReelsTab } from "./ReelsTab";
import { UnreadDot } from "./UnreadDot";

const AnalyticsView = dynamic(() => import("./AnalyticsView").then((m) => m.AnalyticsView));
const PromotionTab = dynamic(() => import("./PromotionTab").then((m) => m.PromotionTab));

/** The own picture of a business, drafts too; the first of the gallery when it has no cover. */
function ownPhoto(business: DirectoryBusiness, width: 160 | 960): string | null {
  const asset = business.media?.cover ?? business.media?.gallery[0] ?? business.media?.logo;
  return asset ? sizedBusinessImage(businessMediaUrl(business.id, asset, "mine"), width) : null;
}

/**
 * The profile of a member with a business (the owner's drawings of 2026-12-23): the head, three
 * facts, four tabs and the lists. One page for a phone and a computer; there the head and the
 * lists stand beside the tabs. The prism belongs to the founder alone; everybody else has a card
 * in the metal of her membership, which grants nothing.
 */
export function OwnerProfile({
  accountId,
  name,
  facts,
  profile,
  administrator,
  inspector,
  active,
  error,
  onSection,
  onAddBusiness,
  onLogout,
}: {
  accountId: string;
  name: string;
  facts: AccountOverviewFacts | null;
  profile: PersonalProfile | null;
  administrator: boolean;
  inspector: boolean;
  active: boolean;
  error?: ReactNode;
  onSection: (section: AccountSection) => void;
  onAddBusiness: () => void;
  onLogout?: () => void;
}) {
  const { t, locale } = useI18n();
  const installed = useOptionalAppPwa()?.installed ?? true;
  const [tab, setTab] = useState<ProfileTab>("businesses");
  const [businesses, setBusinesses] = useState<DirectoryBusiness[] | null>(null);
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setUnread(false);
    directoryActorRequest(accountId)("mine", { signal: controller.signal })
      .then((list) => {
        if (!controller.signal.aborted) setBusinesses(list.items as DirectoryBusiness[]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnread(true);
      });
    return () => controller.abort();
  }, [accountId, active]);
  const images = useMemo(
    () =>
      new Map(
        (businesses ?? []).flatMap((business) => {
          const photo = ownPhoto(business, 160);
          return photo ? [[business.id, photo] as const] : [];
        }),
      ),
    [businesses],
  );
  const displayName = profile?.name ?? name;
  const photo = profile ? personalProfileImage(profileImageUrl(profile, "photo")) : null;
  const founder = facts?.founder ?? profile?.platformFounder ?? false;
  const tier = facts?.package ?? "basic";
  const year = facts ? `${new Date(facts.joinedAt).getFullYear()}.` : "–";
  const rating = facts?.businessRating;
  const stats: [string, string][] = founder
    ? [
        ["∞", t("Djelatnosti")],
        ["∞", t("Reels")],
        [year, t("Osnovano")],
      ]
    : [
        [
          facts ? localNumber(locale, facts.businesses) : "–",
          t(
            bosnianForm(
              facts?.businesses ?? 1,
              msg("Djelatnost"),
              msg("Djelatnosti"),
              msg("Djelatnosti"),
            ),
          ),
        ],
        [
          rating?.count
            ? localNumber(locale, Math.round((rating.sum / rating.count) * 10) / 10)
            : "–",
          t("Ocjena"),
        ],
        [year, t("Član od")],
      ];
  const full =
    facts !== null && facts.businessLimit !== null && facts.businesses >= facts.businessLimit;
  const incomplete = facts?.businessList.filter((business) => business.gaps) ?? [];
  const waiting = facts?.home?.waiting ?? [];
  const now = new Date();
  const places = placeGroups({
    installed,
    playEdition: IS_PLAY_EDITION,
    supportAvailable: getSupportConfig() !== null,
  });
  const requests = (
    <>
      <PanelItem
        icon={phCalendarBlank}
        title={t("Zahtjevi i termini")}
        end={facts?.pendingRequests || undefined}
        onClick={() => onSection("appointments")}
      />
      <PanelItem icon={phStorefront} title={t("Uredi ponudu")} href="/nalog/ponuda" />
    </>
  );
  const notifications = (
    <PanelItem
      icon={phBell}
      title={t("Obavijesti")}
      end={<UnreadDot />}
      href={accountNotificationsPath}
    />
  );
  const settings = (
    <PanelItem icon={phGearSix} title={t("Postavke")} onClick={() => onSection("settings")} />
  );
  const avatar = (size: number) => (
    <span className={styles.avatar}>
      <i aria-hidden="true" />
      <span>
        {photo ? (
          <Image src={photo} alt="" width={size} height={size} unoptimized />
        ) : (
          profileInitials(displayName)
        )}
      </span>
    </span>
  );
  const title = (
    <strong className={styles.name}>
      <bdi>{displayName}</bdi>
      {profile?.verified && <VerificationBadge kind="person" />}
    </strong>
  );
  return (
    <div className={styles.profile} data-owner-profile="" data-design="owner-profile">
      {founder && (
        <div className={styles.backdrop} aria-hidden="true">
          <LogoPattern className={styles.backdropPattern} />
        </div>
      )}
      <div className={styles.side}>
        <header className={styles.bar}>
          <h1>{t("Profil")}</h1>
          <ShareButton
            title={displayName}
            path={`/ljudi/${encodeURIComponent(accountId)}`}
            className={styles.tool}
            statusClassName={styles.status}
          />
          <button
            type="button"
            className={styles.tool}
            aria-label={t("Postavke")}
            onClick={() => onSection("settings")}
          >
            <Ph icon={phGearSix} />
          </button>
        </header>
        {founder ? (
          <div className={styles.diamond}>
            <div className={styles.jewel}>
              {avatar(204)}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 0C12.800 7 17 11.200 24 12 17 12.800 12.800 17 12 24 11.200 17 7 12.800 0 12 7 11.200 11.200 7 12 0z" />
              </svg>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 0C12.800 7 17 11.200 24 12 17 12.800 12.800 17 12 24 11.200 17 7 12.800 0 12 7 11.200 11.200 7 12 0z" />
              </svg>
            </div>
            {title}
            <span className={styles.prism}>
              <Ph icon={phFullCrownSimple} size={18} />
              {t("Osnivač AhiBizza")} · Diamond
            </span>
            <span className={styles.chips}>
              <span>{t("Prvi član")}</span>
              <span>{t("Vlasnik djelatnosti")}</span>
              {facts?.memberNumber && <span>{formatMemberNumber(facts.memberNumber)}</span>}
            </span>
          </div>
        ) : (
          <div className={styles.metal} data-tier={tier}>
            <LogoPattern className={styles.metalPattern} />
            {avatar(164)}
            <div>
              {title}
              <span className={styles.line}>
                {profile?.city && (
                  <>
                    <bdi>{profile.city}</bdi> ·{" "}
                  </>
                )}
                {t("vlasnik djelatnosti")}
              </span>
              {/* Unknown until the account has answered: never "Basic" for somebody who pays. */}
              <span className={styles.member} data-unknown={!facts || undefined}>
                {t("Članarina")} {packageName(tier)}
              </span>
            </div>
          </div>
        )}
        <dl className={styles.stats}>
          {stats.map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={styles.main}>
        <ProfileTabs tab={tab} onTab={setTab} />
        <div
          id="profile-panel"
          role="tabpanel"
          aria-labelledby={`profile-tab-${tab}`}
          className={styles.panel}
          key={tab}
        >
          {tab === "analytics" ? (
            <AnalyticsView accountId={accountId} photo={photo} />
          ) : tab === "promotion" ? (
            facts ? (
              <PromotionTab
                accountId={accountId}
                offered={facts.sponsored === true}
                images={images}
              />
            ) : (
              (error ?? <LoadingSkeleton label={t("Učitavanje…")} />)
            )
          ) : tab === "reels" ? (
            <ReelsTab accountId={accountId} />
          ) : (
            <>
              {error}
              <section className={styles.businesses}>
                <header>
                  <h2>{t("Moje djelatnosti")}</h2>
                  <button type="button" onClick={() => onSection("businesses")}>
                    {t("Sve")} {facts && `(${facts.businesses})`}
                  </button>
                </header>
                {businesses === null &&
                  (unread ? (
                    <p className={panel.note}>
                      {t(
                        "Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.",
                      )}
                    </p>
                  ) : (
                    <LoadingSkeleton label={t("Učitavanje…")} />
                  ))}
                {businesses?.map((business) => (
                  <BusinessPhoto
                    key={business.id}
                    business={business}
                    manage={() => onSection("businesses")}
                  />
                ))}
              </section>
              {incomplete.length === 1 && (
                <p className={panel.note}>
                  {t("Djelatnost {title} još nije potpuna. Otvori je i dopuni što nedostaje.", {
                    title: `„${incomplete[0]?.title}“`,
                  })}
                </p>
              )}
              {incomplete.length > 1 && (
                <p className={panel.note}>
                  {t("Nepotpune djelatnosti: {count}. Otvori svaku i dopuni što nedostaje.", {
                    count: incomplete.length,
                  })}
                </p>
              )}
              {facts?.membershipLapsed ? (
                <p className={panel.note}>
                  {t(membershipLapsedText)}{" "}
                  <Link href={membershipPath} prefetch={false} className={panel.inline}>
                    {t("Moja članarina")}
                  </Link>
                </p>
              ) : full ? (
                <p className={panel.note}>{t(packageFullText)}</p>
              ) : (
                facts && (
                  <PanelList>
                    <PanelItem
                      icon={phPlus}
                      title={t("Dodaj djelatnost")}
                      onClick={onAddBusiness}
                    />
                  </PanelList>
                )
              )}
              {facts?.freeUntil && (
                <p className={panel.note}>
                  {t("Članarina")} {packageName(tier)} {t("besplatno do")}{" "}
                  <time dateTime={facts.freeUntil}>{localDate(facts.freeUntil, locale)}</time>
                </p>
              )}
              {facts?.nextAppointment && (
                <NextAppointmentCard
                  row={facts.nextAppointment}
                  open={() => onSection("appointments")}
                />
              )}
              {waiting.length > 0 && (
                <PanelGroup title={t("Čeka tebe")}>
                  {waiting.map((row) => {
                    const { title: what, sub } = waitingText(row, now, locale, t);
                    return (
                      <PanelItem
                        key={`${row.kind}:${row.at}:${row.href}`}
                        title={<bdi>{what}</bdi>}
                        sub={<bdi>{sub}</bdi>}
                        end={<time dateTime={row.at}>{agoText(row.at, now, locale, t)}</time>}
                        href={row.href}
                      />
                    );
                  })}
                </PanelGroup>
              )}
              <BusinessToday key={accountId} accountId={accountId} active={active} />
            </>
          )}
        </div>
      </div>
      {/* On a phone the lists belong to the first tab; a computer has room for them always. */}
      <nav
        className={styles.lists}
        aria-label={t("Moj profil")}
        data-tab={tab === "businesses" ? undefined : "other"}
      >
        {founder ? (
          <>
            <PanelList>
              <PanelItem
                icon={phCreditCard}
                title={t("Kartica osnivača")}
                end={<span className={styles.ice}>Diamond</span>}
                href={memberCardPath}
              />
              <PanelItem
                icon={phSwap}
                title={t("Prebaci na administraciju")}
                href={administrator ? "/administracija" : "/prijava?administracija=1"}
              />
              {notifications}
              {settings}
            </PanelList>
            <PanelList>{requests}</PanelList>
          </>
        ) : (
          <>
            <PanelList>{requests}</PanelList>
            <PanelList>
              <PanelItem
                icon={phCreditCard}
                title={t("Članarina")}
                end={facts ? packageName(tier) : undefined}
                href={facts?.billing ? membershipPath : memberCardPath}
              />
              {settings}
            </PanelList>
          </>
        )}
        <PanelGroup title={t("Moj AhiBizz")}>
          <PanelItem icon={phUser} title={t("Uredi profil")} onClick={() => onSection("profile")} />
          {!founder && (
            <PanelItem icon={phCreditCard} title={t("Članska kartica")} href={memberCardPath} />
          )}
          {!founder && notifications}
          <PanelItem icon={phCar} title={t("Najam i smještaj")} href="/nalog/moji-zahtjevi" />
          <PanelItem icon={phHeart} title={t("Sačuvano")} onClick={() => onSection("saved")} />
          <PanelItem
            icon={phUsers}
            title={t("Prijatelji")}
            end={facts?.friends || undefined}
            onClick={() => onSection("connections")}
          />
          <PanelItem icon={phMedal} title={t("Bedževi")} href="/nalog/bedzevi" />
          {facts?.sponsored && (
            <PanelItem
              icon={phCreditCard}
              title={t("Ahi krediti")}
              end={
                facts.credits === "unlimited"
                  ? "∞"
                  : facts.credits !== undefined && localNumber(locale, facts.credits)
              }
              href={creditsPath}
            />
          )}
          {socialPostsOffered && facts?.package && (
            <PanelItem icon={phMegaphone} title={t("Marketing")} href={marketingPath} />
          )}
          {inspector && (
            <PanelItem
              icon={phShieldCheck}
              title={t("Inspekcija")}
              href={moderationPaths.inspection}
            />
          )}
          {administrator && !founder && (
            <PanelItem icon={phShieldCheck} title={t("Administracija")} href="/administracija" />
          )}
          {administrator && (
            <PanelItem
              icon={phSwap}
              title={t("Ko vodi administraciju")}
              href="/administracija/odvojena"
            />
          )}
        </PanelGroup>
        {/* A computer holds these in the header and in the menu under the picture. */}
        <div className={styles.phoneOnly}>
          {places.map((group) => (
            <RowGroup key={group.id} title={t(group.title)}>
              {group.rows.map((row) => (
                <Row
                  key={row.label}
                  icon={row.icon}
                  title={t(row.label)}
                  {...(row.href
                    ? { href: row.href }
                    : { end: <RowPill kind="off">{t("Uskoro")}</RowPill> })}
                />
              ))}
            </RowGroup>
          ))}
          <RowGroup title={t("Nalog")}>
            <AccountSwitch currentId={accountId} />
          </RowGroup>
          {onLogout && (
            <RowGroup>
              <Row icon="logout" tone="danger" title={t("Odjava")} onClick={onLogout} end={false} />
            </RowGroup>
          )}
        </div>
      </nav>
    </div>
  );
}

/** One own business as a wide photo: its name, mark and whether it is open. */
function BusinessPhoto({ business, manage }: { business: DirectoryBusiness; manage: () => void }) {
  const { t, locale } = useI18n();
  const photo = ownPhoto(business, 960);
  const state = ownBusinessState(business);
  const live = business.status === "published" && !business.suspended;
  const inside = (
    <>
      {photo ? (
        // biome-ignore lint/performance/noImgElement: the private copy of the own photo.
        <img src={photo} alt="" />
      ) : (
        <Ph icon={phFullStorefront} size={54} className={styles.noPhoto} />
      )}
      {(!live || state.tone) && <em data-tone={state.tone}>{t(state.text)}</em>}
      <span className={styles.caption}>
        <strong>
          <bdi>{business.title}</bdi>
        </strong>
        <span>
          {business.reviews && business.reviews.count > 0 && (
            <b>
              <Ph icon={phFullStar} size={16} />
              {localNumber(
                locale,
                Math.round((business.reviews.sum / business.reviews.count) * 10) / 10,
              )}
            </b>
          )}
          <bdi>{business.city}</bdi>
          {live && <BusinessOpenStatus details={business.details} inline />}
        </span>
      </span>
    </>
  );
  return live ? (
    <Link href={`/djelatnosti/${business.id}`} prefetch={false} className={styles.photo}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={manage} className={styles.photo}>
      {inside}
    </button>
  );
}
