"use client";

import Link from "next/link";
import { useId } from "react";
import { adminMenuCurrent, adminMenuGroups } from "../../lib/admin-tabs";
import { homePath } from "../../lib/front-page";
import { AccountSwitch } from "../account/AccountSwitch";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./navigation.module.css";

/**
 * The administration's Meni: every place that is not one of its tabs, in groups, then the way
 * back to the public page and the switch between accounts (formerly at the foot of the sidebar).
 * The same list opens under "Meni" on a computer and as a sheet on a phone.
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
    <div className={styles.adminList}>
      {adminMenuGroups.map((group) => (
        <section key={group.id} aria-labelledby={`${id}-${group.id}`}>
          <h3 id={`${id}-${group.id}`}>{t(group.title)}</h3>
          {group.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className={styles.menuRow}
              aria-current={current === item.href ? "page" : undefined}
              onClick={onNavigate}
            >
              <Icon name={item.icon} />
              <span>{t(item.label)}</span>
            </Link>
          ))}
        </section>
      ))}
      <div className={styles.adminFoot}>
        <Link href={homePath} prefetch={false} className={styles.menuRow} onClick={onNavigate}>
          <Icon name="external" />
          <span>{t("Javna stranica")}</span>
        </Link>
        {accountId && <AccountSwitch currentId={accountId} buttonClassName={styles.menuRow} />}
      </div>
    </div>
  );
}
