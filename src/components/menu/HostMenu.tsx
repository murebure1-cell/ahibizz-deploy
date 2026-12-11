"use client";

import Link from "next/link";
import type { AccountOverviewFacts } from "../../lib/account-overview";
import { accountShortcuts } from "../../lib/account-shortcuts";
import type { AppMenuGroup } from "../../lib/app-menu";
import { localeNames } from "../../lib/i18n/locales";
import { memberCardPath } from "../../lib/member-card";
import { moderationPaths } from "../../lib/moderation";
import { localNumber } from "../../lib/number-format";
import { membershipPath, type PackageId } from "../../lib/packages";
import { marketingPath } from "../../lib/social-posts";
import { creditsPath, sponsoredPath } from "../../lib/sponsored";
import { ListGroup, ListRow } from "../account/AccountRows";
import { AccountSwitch } from "../account/AccountSwitch";
import { languageSettingsPath } from "../account/ProfileHome";
import screen from "../account/screen.module.css";
import { UnreadDot } from "../account/UnreadDot";
import { creditBalance } from "../billing/credit-count";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { MemberCard } from "../membership/MemberCard";
import { MembershipTitle } from "../membership/MembershipTitle";
import { profileInitials } from "../people/PersonalProfileCard";
import { RowPill } from "../ui/Rows";
import type { MenuAccount } from "./AppMenu";
import styles from "./host-menu.module.css";
import { useSignOut } from "./use-sign-out";

/** What the owner's Meni shows of the account overview; the menu still opens without it. */
export type MenuFacts = Pick<
  AccountOverviewFacts,
  "joinedAt" | "businesses" | "businessLimit" | "billing" | "sponsored" | "credits"
>;

/**
 * "Meni", the fifth tab of the business owner's mode (prototype screen "meni", Airbnb's hosting
 * menu): the person and the membership, the owner's own places, the account, help and the rules,
 * and sign-out. "Pređi na korisnika" floats above the bar (navigation/TabBar.tsx).
 */
export function HostMenu({
  account,
  packageId,
  facts,
  help,
  admin,
}: {
  account: MenuAccount;
  packageId: PackageId | null;
  facts: MenuFacts | null;
  /** The help and rules rows, the same list as everywhere (lib/app-menu.ts). */
  help: AppMenuGroup | undefined;
  admin: AppMenuGroup | undefined;
}) {
  const { t, locale } = useI18n();
  const { leaving, error, signOut } = useSignOut(account.id);
  const credits = creditBalance(t, locale, facts?.credits);
  const sinceYear = facts ? new Date(facts.joinedAt).getFullYear() : new Date().getFullYear();
  return (
    <main
      id="glavni-sadrzaj"
      className={screen.screen}
      data-root-screen="hostMenu"
      data-design="host-menu-screen"
    >
      <header className={screen.rootHead}>
        <h1 className={screen.big} tabIndex={-1}>
          {t("Meni")}
        </h1>
        <Link
          href={accountShortcuts.notifications}
          className={`${screen.round} ${screen.phoneOnly}`}
          aria-label={t("Obavijesti")}
          prefetch={false}
        >
          <Icon name="bell" />
          <UnreadDot placement="corner" />
        </Link>
      </header>

      <Link href={accountShortcuts.profile} className={styles.person} prefetch={false}>
        <span
          className={styles.avatar}
          data-founder={account.founder ? "" : undefined}
          aria-hidden="true"
        >
          {profileInitials(account.name)}
        </span>
        <span className={styles.personText}>
          <strong>
            <bdi>{account.name}</bdi>
          </strong>
          <span>{t("Lični podaci")}</span>
        </span>
        <Icon name="chevron" className={styles.chevron} />
      </Link>

      {packageId && (
        <Link
          href={facts?.billing ? membershipPath : memberCardPath}
          className={`${screen.card} ${screen.press} ${styles.membership}`}
          prefetch={false}
        >
          <span className={styles.miniCard} aria-hidden="true">
            <MemberCard
              tier={packageId}
              name={account.name}
              sinceYear={sinceYear}
              size="fill"
              decorative
              shimmer
              t={t}
            />
          </span>
          <span className={styles.membershipText}>
            <strong>
              <MembershipTitle pack={packageId} />
            </strong>
            {facts && facts.businessLimit !== null && (
              <span>
                {t("{count} od {limit} djelatnosti", {
                  count: localNumber(locale, facts.businesses),
                  limit: localNumber(locale, facts.businessLimit),
                })}
              </span>
            )}
          </span>
          <Icon name="chevron" className={styles.chevron} />
        </Link>
      )}

      <ListGroup title={t("Djelatnosti")}>
        <ListRow icon="shop" title={t("Moje djelatnosti")} href={accountShortcuts.businesses} />
        <ListRow icon="plus" title={t("Dodaj djelatnost")} href={accountShortcuts.newBusiness} />
        <ListRow icon="chart" title={t("Analitika")} href="/nalog/analitika" />
        <ListRow extra="film" title={t("Moji reels")} href={accountShortcuts.manageReels} />
        {facts?.sponsored ? (
          <>
            <ListRow extra="megaphone" title={t("Sponzorisano")} href={sponsoredPath} />
            <ListRow extra="coin" title={t("Ahi krediti")} value={credits} href={creditsPath} />
          </>
        ) : (
          <ListRow
            extra="megaphone"
            title={t("Sponzorisano")}
            end={<RowPill kind="off">{t("Uskoro")}</RowPill>}
          />
        )}
        <ListRow extra="tag" title={t("Marketing")} href={marketingPath} />
      </ListGroup>

      <ListGroup title={t("Nalog")}>
        <ListRow icon="sliders" title={t("Postavke naloga")} href={accountShortcuts.settings} />
        {packageId && (
          <ListRow icon="card" title={t("Moja članska kartica")} href={memberCardPath} />
        )}
        <ListRow
          icon="globe"
          title={t("Jezik i izgled")}
          value={localeNames[locale]}
          href={languageSettingsPath}
        />
        {account.inspector && (
          <ListRow icon="shield" title={t("Inspekcija")} href={moderationPaths.inspection} />
        )}
        <AccountSwitch currentId={account.id} />
      </ListGroup>

      {admin && <MenuGroup group={admin} />}
      {help && <MenuGroup group={help} />}

      <div className={styles.leave}>
        <button
          type="button"
          className="button button-ink button-block"
          disabled={leaving}
          onClick={() => void signOut()}
        >
          {t("Odjava")}
        </button>
        {error && (
          <p className={screen.failure} role="alert">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}

function MenuGroup({ group }: { group: AppMenuGroup }) {
  const { t } = useI18n();
  return (
    <ListGroup title={t(group.title)}>
      {group.rows.map((row) =>
        row.href ? (
          <ListRow key={row.label} icon={row.icon} title={t(row.label)} href={row.href} />
        ) : (
          <ListRow
            key={row.label}
            icon={row.icon}
            title={t(row.label)}
            end={<RowPill kind="off">{t("Uskoro")}</RowPill>}
          />
        ),
      )}
    </ListGroup>
  );
}
