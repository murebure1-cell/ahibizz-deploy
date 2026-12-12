"use client";

import Link from "next/link";
import { useId } from "react";
import { adminMenuCurrent, adminMenuGroups } from "../../lib/admin-tabs";
import { languagePath } from "../../lib/app-menu";
import { homePath } from "../../lib/front-page";
import { AccountSwitch } from "../account/AccountSwitch";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./admin-nav.module.css";

/**
 * The administration's Meni: every place that is not one of its tabs, in groups, then the way
 * back to the public page and the switch between accounts (formerly at the foot of the sidebar).
 * It is the prototype's "Meni" page (meni-stranica): the sheet on a phone, and "Sve stranice"
 * under the computer's Meni.
 */
export function AdminMenuList({
  pathname,
  query,
  accountId,
  onNavigate,
}: {
  pathname: string;
  query: URLSearchParams;
  accountId: string | null;
  onNavigate: () => void;
}) {
  const t = useT();
  const id = useId();
  const current = adminMenuCurrent(pathname, query);
  return (
    <div className={styles.page}>
      {adminMenuGroups.map((group) => (
        <section key={group.id} aria-labelledby={`${id}-${group.id}`}>
          <h3 id={`${id}-${group.id}`}>{t(group.title)}</h3>
          {group.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className={styles.row}
              aria-current={current === item.href ? "page" : undefined}
              onClick={onNavigate}
            >
              <Icon name={item.icon} />
              <span>{t(item.label)}</span>
              <Icon name="chevron" />
            </Link>
          ))}
        </section>
      ))}
      <section aria-labelledby={`${id}-settings`}>
        <h3 id={`${id}-settings`}>{t("Postavke")}</h3>
        <Link href="/inspekcija" prefetch={false} className={styles.row} onClick={onNavigate}>
          <Icon name="shield" />
          <span>{t("Pogled inspektora")}</span>
          <Icon name="chevron" />
        </Link>
        <Link href={languagePath} prefetch={false} className={styles.row} onClick={onNavigate}>
          <Icon name="globe" />
          <span>{t("Jezik")}</span>
          <Icon name="chevron" />
        </Link>
        <Link href={homePath} prefetch={false} className={styles.row} onClick={onNavigate}>
          <Icon name="external" />
          <span>{t("Javna stranica")}</span>
          <Icon name="chevron" />
        </Link>
        {accountId && <AccountSwitch currentId={accountId} buttonClassName={styles.row} />}
      </section>
    </div>
  );
}
