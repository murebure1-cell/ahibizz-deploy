"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import { type AccountMenuItem, accountMenu, accountPlace } from "../../lib/account-navigation";
import { useT } from "../i18n/LocaleProvider";
import {
  type PhIconData,
  phCalendarBlank,
  phChartBar,
  phChatCircle,
  phCreditCard,
  phGearSix,
  phHeart,
  phHouse,
  phMegaphone,
  phStorefront,
  phUser,
  phUsers,
} from "../ph-icons";
import { Ph } from "../ui/Panel";
import styles from "./account-shell.module.css";
import { UnreadThreads } from "./UnreadDot";

const icons: Record<AccountMenuItem, PhIconData> = {
  overview: phHouse,
  messages: phChatCircle,
  appointments: phCalendarBlank,
  businesses: phStorefront,
  promotion: phMegaphone,
  statistics: phChartBar,
  membership: phCreditCard,
  profile: phUser,
  saved: phHeart,
  connections: phUsers,
  settings: phGearSix,
};

/** Between the sections of /nalog nothing is loaded again: drafts and unsent work stay. */
function stay(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  const { pathname, search } = event.currentTarget;
  if (pathname !== "/nalog" || window.location.pathname !== "/nalog") return;
  event.preventDefault();
  if (search !== window.location.search) window.history.pushState(null, "", `${pathname}${search}`);
  window.scrollTo({ top: 0, behavior: "instant" });
}

/**
 * The frame of the member's own area on a computer (drawings of 2026-12-23): one side menu beside
 * every page of it. It stands in the layouts, so it stays in place while the pages change, and
 * the item that lights up follows the address. Below 1000 px only the page itself is there.
 */
export function AccountShell({
  offered,
  children,
}: {
  /** Where the items lead whose page depends on the account; null leaves the item out. */
  offered: Partial<Record<AccountMenuItem, string | null>>;
  children: ReactNode;
}) {
  const t = useT();
  const path = usePathname() ?? "";
  const params = useSearchParams();
  const place = accountPlace(path, new URLSearchParams(params?.toString()));
  if (!place) return children;
  return (
    <div className={styles.frame}>
      {/* data-vt-own: the menu stands still while the page beside it changes. */}
      <aside className={styles.sidebar} data-vt-own="">
        <nav aria-label={t("Moj AhiBizz")}>
          {accountMenu.map(({ title, items }) => (
            <section key={title ?? "first"} aria-label={title && t(title)}>
              {title && <span aria-hidden="true">{t(title)}</span>}
              {items
                .filter((item) => offered[item.id] !== null)
                .map((item) => (
                  <Link
                    key={item.id}
                    href={offered[item.id] ?? item.href}
                    prefetch={false}
                    aria-current={place === item.id ? "page" : undefined}
                    onClick={stay}
                  >
                    <Ph icon={icons[item.id]} />
                    <span>{t(item.label)}</span>
                    {item.id === "messages" && <UnreadThreads />}
                  </Link>
                ))}
            </section>
          ))}
        </nav>
      </aside>
      {/* The account's own screens read this name in their css (account.module.css). */}
      <div className={styles.main} data-account-main="">
        {children}
      </div>
    </div>
  );
}
