"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  createContext,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  type AdminMenuItem,
  adminMenu,
  adminPlace,
  adminSectionPath,
} from "../../lib/admin-navigation";
import { type AdminNow, adminItemCount, readAdminNow } from "../../lib/admin-today";
import { AccountSwitch } from "../account/AccountSwitch";
import {
  type PhIconData,
  phArticle,
  phChartBar,
  phEnvelopeSimple,
  phHouse,
  phShieldCheck,
  phSlidersHorizontal,
  phSquaresFour,
  phStorefront,
  phUsers,
} from "../ph-icons";
import { PanelFace, Ph } from "../ui/Panel";
import { useAdminResource } from "./admin-data";
import styles from "./admin-shell.module.css";

export const adminIcons: Record<AdminMenuItem, PhIconData> = {
  today: phHouse,
  members: phUsers,
  businesses: phStorefront,
  rules: phShieldCheck,
  mail: phEnvelopeSimple,
  numbers: phChartBar,
  content: phArticle,
  system: phSlidersHorizontal,
  more: phSquaresFour,
};
/** The dock holds the four items of every day; the other three stand under "Više". */
const dock = [
  ...adminMenu.slice(0, 4),
  { id: "more" as const, label: "Više", short: undefined, href: adminSectionPath("more") },
];

type Shell = {
  /** The administrator's name, as the account switch shows it. */
  name: string;
  now: AdminNow | null;
  /** Letters in Pošta that wait for an answer; zero while the mailbox cannot be read. */
  mail: number;
  refresh: () => void;
  /** The address of a list as it was last seen, with its filter, search and page. */
  asLeft: (href: string) => string;
};
const ShellContext = createContext<Shell>({
  name: "",
  now: null,
  mail: 0,
  refresh: () => {},
  asLeft: (href) => href,
});
/** What waits and works, for a screen inside the frame, and a way to ask again after a decision. */
export const useAdminShell = () => useContext(ShellContext);

/**
 * The one frame of the administration and of the content editing (drawings of 2026-12-23): the
 * sidebar with seven items on a computer, the dock of five on a phone. It stands in the layout,
 * so it stays in place while the pages change; the item that lights up follows the address.
 */
export function AdminShell({
  accountId,
  name,
  children,
}: {
  accountId: string;
  name: string;
  children: ReactNode;
}) {
  const path = usePathname() ?? "";
  const query = useSearchParams()?.toString() ?? "";
  const place = useMemo(() => adminPlace(path, new URLSearchParams(query)), [path, query]);
  const { data, reload } = useAdminResource(
    accountId,
    place ? "/api/admin/today" : null,
    null,
    readAdminNow,
  );
  const { data: letters, reload: reloadMail } = useAdminResource(
    accountId,
    place ? "/api/admin/posta/broj" : null,
    "count",
    Number,
  );
  const mail = letters || 0;
  const refresh = useCallback(() => {
    reload();
    reloadMail();
  }, [reload, reloadMail]);
  // Counted again on every change of screen: a decision made on one page shows on the next.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the screen is the trigger.
  useEffect(refresh, [path, place?.item, place?.part]);
  const left = useRef(new Map<string, string>());
  useEffect(() => {
    const part = place?.part;
    // One opened from a list is not the list, and a word about the last step belongs to it alone.
    const one = /(?:^|&)(?:djelatnost|nova|zahtjev|status)=/.test(query);
    if (part && !one && part.split("?", 1)[0] === path) left.current.set(part, `${path}?${query}`);
  }, [place, path, query]);
  const asLeft = useCallback((href: string) => left.current.get(href) ?? href, []);
  const shell = useMemo(
    () => ({ name, now: data, mail, refresh, asLeft }),
    [name, data, mail, refresh, asLeft],
  );
  if (!place) return children;

  /** Between the sections of /administracija nothing is loaded again: unsaved work stays. */
  function stay(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const link = (event.target as Element).closest("a[href]");
    if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self")) return;
    const url = new URL(link.href);
    if (url.origin !== window.location.origin || url.pathname !== "/administracija") return;
    if (window.location.pathname !== "/administracija") return;
    event.preventDefault();
    if (url.search !== window.location.search)
      window.history.pushState(null, "", `${url.pathname}${url.search}`);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const number = (item: AdminMenuItem) =>
    (data ? adminItemCount(data.counts, item) : 0) +
    (item === "mail" || item === "more" ? mail : 0);
  // On a phone the items without a place in the dock are reached through "Više".
  const docked = dock.some((item) => item.id === place.item) ? place.item : "more";
  return (
    <ShellContext value={shell}>
      <div className={styles.layout} data-admin-shell="" onClickCapture={stay}>
        <aside className={styles.sidebar}>
          <Link href="/" className={styles.logo} aria-label="AhiBizz, početna stranica">
            <b>ahi</b>bizz<b>.</b>
          </Link>
          <nav className={styles.nav} aria-label="Administracija">
            {adminMenu.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                prefetch={false}
                aria-current={place.item === item.id ? "page" : undefined}
              >
                <Ph icon={adminIcons[item.id]} />
                <span>{item.label}</span>
                {number(item.id) > 0 && (
                  <b>
                    {number(item.id)}
                    <span className={styles.srOnly}> čeka</span>
                  </b>
                )}
              </Link>
            ))}
          </nav>
          <AccountSwitch currentId={accountId} buttonClassName={styles.account} signOut>
            <PanelFace name={name} size={32} />
            <span>
              <strong>{name}</strong>
              <small>Prebaci nalog</small>
            </span>
          </AccountSwitch>
        </aside>
        <div className={styles.content}>{children}</div>
        <nav className={styles.dock} aria-label="Administracija">
          {dock.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              prefetch={false}
              aria-label={`${item.short ?? item.label}${number(item.id) > 0 ? `, čeka ${number(item.id)}` : ""}`}
              aria-current={docked === item.id ? "page" : undefined}
            >
              <Ph icon={adminIcons[item.id]} size={26} />
              {number(item.id) > 0 && <i aria-hidden="true" />}
            </Link>
          ))}
        </nav>
      </div>
    </ShellContext>
  );
}
