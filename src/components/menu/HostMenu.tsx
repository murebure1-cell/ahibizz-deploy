"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { AccountOverviewFacts } from "../../lib/account-overview";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { type AppMenuGroup, languageSettingsPath } from "../../lib/app-menu";
import { localeNames } from "../../lib/i18n/locales";
import { memberCardPath } from "../../lib/member-card";
import { localNumber } from "../../lib/number-format";
import { membershipPath, type PackageId } from "../../lib/packages";
import { creditsPath } from "../../lib/sponsored";
import { ListGroup, ListRow } from "../account/AccountRows";
import { AccountSwitch } from "../account/AccountSwitch";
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
 * menu): the person and the membership, then the owner's groups of lib/app-menu.ts (the owner's
 * own places, the account, administration, help and the rules), and sign-out. "Pređi na
 * korisnika" floats above the bar (navigation/TabBar.tsx).
 */
export function HostMenu({
  account,
  packageId,
  facts,
  groups,
}: {
  account: MenuAccount;
  packageId: PackageId | null;
  facts: MenuFacts | null;
  /** appMenuGroups in the owner's mode: the rows are listed there once. */
  groups: AppMenuGroup[];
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

      {groups.map((group) => (
        <MenuGroup
          key={group.id}
          group={group}
          values={{ [creditsPath]: credits, [languageSettingsPath]: localeNames[locale] }}
        >
          {group.id === "account" && <AccountSwitch currentId={account.id} />}
        </MenuGroup>
      ))}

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

/** One group of the menu; a row without an address is announced and says "Uskoro". */
function MenuGroup({
  group,
  values,
  children,
}: {
  group: AppMenuGroup;
  /** A value shown at the end of the row that leads to this address. */
  values: Record<string, ReactNode>;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <ListGroup title={t(group.title)}>
      {group.rows.map((row) =>
        row.href ? (
          <ListRow
            key={row.label}
            icon={row.icon}
            title={t(row.label)}
            value={values[row.href]}
            href={row.href}
          />
        ) : (
          <ListRow
            key={row.label}
            icon={row.icon}
            title={t(row.label)}
            end={<RowPill kind="off">{t("Uskoro")}</RowPill>}
          />
        ),
      )}
      {children}
    </ListGroup>
  );
}
