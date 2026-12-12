"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { AccountOverviewFacts } from "../../lib/account-overview";
import type { AccountSection } from "../../lib/account-return";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { languageSettingsPath } from "../../lib/app-menu";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { localeNames } from "../../lib/i18n/locales";
import { investmentPaths } from "../../lib/investment";
import { invitePath } from "../../lib/invite";
import { memberCardPath } from "../../lib/member-card";
import { moderationPaths } from "../../lib/moderation";
import {
  membershipLapsedText,
  membershipPath,
  packageFullText,
  packageName,
} from "../../lib/packages";
import { type PersonalProfile, profileImageUrl } from "../../lib/people";
import {
  completionParts,
  missingProfileParts,
  profileCompletionPath,
} from "../../lib/profile-completion";
import { creditsPath } from "../../lib/sponsored";
import { creditBalance } from "../billing/credit-count";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { MemberCard } from "../membership/MemberCard";
import { HeaderBell } from "../messaging/HeaderBell";
import { personalProfileImage, profileInitials } from "../people/PersonalProfileCard";
import { useOptionalAppPwa } from "../pwa/AppPwa";
import { VerificationBadge } from "../VerificationBadge";
import { ListGroup, ListRow } from "./AccountRows";
import styles from "./profile-home.module.css";
import screen from "./screen.module.css";

/**
 * "Profil", the fifth version's account root (Airbnb's Profile): the person's card with the
 * membership, the businesses and the year of joining, the member card and badges, the way to
 * add a business, then the account's rows, AhiBizz, help and the rules, and sign-out. "Pređi na
 * vlasnika djelatnosti" floats above the bar (navigation/TabBar.tsx) for a person with a business.
 */
export function ProfileHome({
  facts,
  name,
  administrator,
  inspector,
  profile,
  onSection,
  onAddBusiness,
  onLogout,
  leaving = false,
  error,
}: {
  facts: AccountOverviewFacts | null;
  name: string;
  administrator: boolean;
  inspector: boolean;
  profile: PersonalProfile | null;
  onSection: (section: AccountSection) => void;
  onAddBusiness: () => void;
  onLogout: () => void;
  leaving?: boolean;
  error?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const installed = useOptionalAppPwa()?.installed ?? false;
  const numbers = new Intl.NumberFormat(locale === "bs" ? "de-DE" : locale, {
    numberingSystem: "latn",
  });
  const displayName = profile?.name ?? name;
  const photo = profile ? personalProfileImage(profileImageUrl(profile, "photo")) : null;
  const pack = facts?.package ?? null;
  const full =
    facts !== null && facts.businessLimit !== null && facts.businesses >= facts.businessLimit;
  const credits = creditBalance(t, locale, facts?.credits);
  const joined = facts ? new Date(facts.joinedAt).getFullYear() : null;
  const missing = profile ? missingProfileParts(profile).length : 0;
  return (
    <div className={screen.screen} data-root-screen="profile" data-design="profile-home">
      <header className={screen.rootHead}>
        <h1 className={screen.big} tabIndex={-1}>
          {t("Profil")}
        </h1>
        {/* On a computer the site header already has the bell. */}
        <HeaderBell className={screen.phoneOnly} />
      </header>

      <button
        type="button"
        className={`${screen.card} ${screen.press} ${styles.person}`}
        onClick={() => onSection("profile")}
      >
        <span className={screen.srOnly}>{t("Uredi profil")}: </span>
        <span className={styles.personStart}>
          <span
            className={styles.avatar}
            data-founder={profile?.platformFounder ? "" : undefined}
            aria-hidden="true"
          >
            {photo ? (
              <Image src={photo} alt="" width={208} height={208} unoptimized />
            ) : (
              profileInitials(displayName)
            )}
          </span>
          <span className={styles.name}>
            <bdi>{displayName}</bdi>
            {profile?.verified && <VerificationBadge kind="person" />}
          </span>
          {profile?.city && (
            <span className={styles.city} dir="auto">
              {profile.city}
            </span>
          )}
        </span>
        <span className={styles.facts}>
          {facts ? (
            <>
              {pack ? (
                <span className={styles.fact}>
                  <strong data-business={pack === "business" ? "" : undefined}>
                    {packageName(pack)}
                  </strong>
                  <span>{t("Članarina")}</span>
                </span>
              ) : (
                administrator && (
                  <span className={styles.fact}>
                    <strong>{t("Administrator")}</strong>
                    <span>{t("Uloga")}</span>
                  </span>
                )
              )}
              <span className={styles.fact}>
                <strong>{numbers.format(facts.businesses)}</strong>
                <span>{t("Djelatnosti")}</span>
              </span>
              {joined !== null && (
                <span className={styles.fact}>
                  <strong>{joined}</strong>
                  <span>{t("Član od")}</span>
                </span>
              )}
            </>
          ) : (
            [0, 1, 2].map((key) => (
              <span key={key} className={styles.fact} aria-hidden="true">
                <span className={`ui-skeleton ${styles.factPending}`} />
              </span>
            ))
          )}
        </span>
      </button>

      <div className={styles.tiles}>
        {pack && (
          <Link
            href={memberCardPath}
            className={`${screen.card} ${screen.press} ${styles.tile}`}
            prefetch={false}
          >
            <span className={styles.miniCard} aria-hidden="true">
              <MemberCard
                tier={pack}
                name={displayName}
                sinceYear={joined ?? new Date().getFullYear()}
                size="fill"
                decorative
                shimmer
                t={t}
              />
            </span>
            {t("Moja članska kartica")}
          </Link>
        )}
        <Link
          href="/nalog/bedzevi"
          className={`${screen.card} ${screen.press} ${styles.tile}`}
          prefetch={false}
          data-alone={pack ? undefined : ""}
        >
          <span className={styles.badges} aria-hidden="true">
            <span>
              <Icon name="star" />
            </span>
            <span>
              <Icon name="user" />
            </span>
            <span>
              <Icon name="clock" />
            </span>
          </span>
          {t("Bedževi")}
        </Link>
      </div>

      {/* Offered while "O meni", the city or the skills are missing; gone once all three stand. */}
      {profile && missing > 0 && (
        <Link
          href={profileCompletionPath}
          className={`${screen.card} ${screen.press} ${styles.invite}`}
          prefetch={false}
          data-design="profile-completion-card"
        >
          <span className={styles.completeMark} aria-hidden="true">
            <Icon name="user" />
          </span>
          <span className={styles.inviteText}>
            <strong>{t("Dopuni profil")}</strong>
            <span>{t("Dodaj „O meni”, grad i vještine u tri kratka koraka.")}</span>
          </span>
          <span className={styles.completeCount}>
            {t("{done} od {total}", {
              done: completionParts.length - missing,
              total: completionParts.length,
            })}
          </span>
        </Link>
      )}
      {facts && !administrator && (
        <AddBusinessCard
          title={
            facts.membershipLapsed
              ? t("Moja članarina")
              : full
                ? t("Moja članarina")
                : facts.businesses > 0
                  ? t("Dodaj još jednu djelatnost")
                  : t("Dodaj svoju djelatnost")
          }
          text={
            facts.membershipLapsed
              ? t(membershipLapsedText)
              : full
                ? t(packageFullText)
                : t("Pokaži ljudima u blizini šta radiš. Prvih 12 mjeseci uz Basic je besplatno.")
          }
          {...(facts.membershipLapsed || full
            ? { href: membershipPath }
            : { onClick: onAddBusiness })}
        />
      )}
      {error}

      <ListGroup className={styles.firstRows}>
        <ListRow icon="sliders" title={t("Postavke naloga")} href={accountShortcuts.settings} />
        {facts?.billing && (
          <ListRow
            icon="card"
            title={t("Moja članarina")}
            value={pack ? packageName(pack) : undefined}
            href={membershipPath}
          />
        )}
        {facts?.sponsored && (
          <ListRow icon="coin" title={t("Ahi krediti")} value={credits} href={creditsPath} />
        )}
        <ListRow
          icon="globe"
          title={t("Jezik i izgled")}
          value={localeNames[locale]}
          href={languageSettingsPath}
        />
        {administrator && (
          <ListRow icon="shield" title={t("Upravljanje platformom")} href="/administracija" />
        )}
      </ListGroup>

      <ListGroup title="AhiBizz">
        <ListRow icon="user" title={t("Ljudi")} onClick={() => onSection("connections")} />
        <ListRow icon="film" title={t("Reels")} href="/reels" />
        {IS_PLAY_EDITION ? (
          <ListRow icon="heart" title={t("AHI zajednica")} value={t("Uskoro")} />
        ) : (
          <ListRow icon="heart" title={t("AHI zajednica")} href="/zajednica" />
        )}
        {IS_PLAY_EDITION ? (
          <ListRow icon="chart" title={t("AHI Investment")} value={t("Uskoro")} />
        ) : (
          <ListRow icon="chart" title={t("AHI Investment")} href={investmentPaths.screen} />
        )}
        {inspector && (
          <ListRow icon="shield" title={t("Inspekcija")} href={moderationPaths.inspection} />
        )}
        <ListRow icon="share" title={t("Pozovi djelatnost")} href={invitePath} />
      </ListGroup>

      <ListGroup title={t("Pomoć i pravila")}>
        <ListRow icon="help" title={t("Pomoć i česta pitanja")} href="/pomoc" />
        <ListRow icon="mail" title={t("Kontakt")} href="/pomoc#kontakt" />
        <ListRow icon="doc" title={t("Pravilnik")} href="/pravila-zajednice" />
        <ListRow icon="shield" title={t("Pravila privatnosti")} href="/privatnost" />
        {!installed && !IS_PLAY_EDITION && (
          <ListRow icon="mobile" title={t("Instaliraj aplikaciju")} href="/instaliraj" />
        )}
      </ListGroup>

      <div className={styles.leave}>
        <button type="button" className={screen.textButton} disabled={leaving} onClick={onLogout}>
          {t("Odjava")}
        </button>
      </div>
    </div>
  );
}

const addBusinessPhoto = "/preview/home.webp";

function AddBusinessCard({
  title,
  text,
  href,
  onClick,
}: {
  title: string;
  text: string;
  href?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <Image
        src={addBusinessPhoto}
        alt=""
        width={152}
        height={152}
        className={styles.inviteImage}
      />
      <span className={styles.inviteText}>
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
    </>
  );
  const className = `${screen.card} ${screen.press} ${styles.invite}`;
  return href ? (
    <Link href={href} className={className} prefetch={false}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={className} onClick={onClick}>
      {inner}
    </button>
  );
}
