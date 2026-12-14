"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { landingPaths } from "../../lib/landing";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./landing.module.css";

/**
 * The phone's bar of the web pages (prototype donja-traka): Istraži, AHI ekosistem, Pomoć and
 * Prijava, or where a signed-in visitor stands. It slides away while the page scrolls down and
 * comes back on the way up; a key that reaches it brings it back too.
 */
export function WebBottomBar({
  signedIn = false,
  entry,
  pages = true,
}: {
  signedIn?: boolean;
  entry: { href: string; label: string };
  pages?: boolean;
}) {
  const t = useT();
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);
  const last = useRef(0);
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y > last.current + 6 && y > 160) setHidden(true);
      else if (y < last.current - 6 || y < 160) setHidden(false);
      last.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const item = (href: string, label: string, icon: IconName) => (
    <Link
      key={href}
      className={styles.barItem}
      href={href}
      aria-current={pathname === href ? "page" : undefined}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </Link>
  );
  return (
    <nav className={styles.bar} aria-label={t("Meni")} data-hidden={hidden || undefined}>
      {item(landingPaths.front, t("Istraži"), "search")}
      {pages && item(landingPaths.ecosystem, t("AHI ekosistem"), "layers")}
      {item("/pomoc", t("Pomoć"), "help")}
      {/* A signed-in visitor sees where she stands: "Uskoro" while closed, else the app. */}
      {signedIn
        ? entry.href === "/uskoro"
          ? item(entry.href, t("Uskoro"), "clock")
          : item(entry.href, t("Početna"), "home")
        : item(landingPaths.signIn, t("Prijava"), "user")}
    </nav>
  );
}
