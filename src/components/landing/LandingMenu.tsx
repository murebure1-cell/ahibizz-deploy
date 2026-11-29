"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type LandingMenuItem, landingMenu } from "../../lib/landing";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./landing.module.css";

/**
 * The landing pages' menu. On a wide screen the links stand in the header; on a narrow one the
 * button opens them as a panel under it and says so (aria-expanded). A link, Escape or a press
 * outside closes the panel. `entry` is the pages' main button (lib/landing.ts), decided on the
 * server.
 */
export function LandingMenu({
  onLanding,
  signedIn,
  entry,
}: {
  onLanding: boolean;
  signedIn: boolean;
  entry: LandingMenuItem;
}) {
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    const onOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (panel.current?.contains(event.target) || toggle.current?.contains(event.target)) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onOutside);
    };
  }, [open]);

  const close = () => setOpen(false);
  return (
    <>
      <button
        ref={toggle}
        type="button"
        className={styles.menuToggle}
        aria-label={open ? t("Zatvori meni") : t("Otvori meni")}
        aria-expanded={open}
        aria-controls="landing-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name={open ? "close" : "menu"} />
      </button>
      <nav
        ref={panel}
        id="landing-menu"
        className={styles.menu}
        data-open={open || undefined}
        aria-label={t("Glavna navigacija")}
      >
        {landingMenu(onLanding, signedIn).map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.href === pathname ? "page" : undefined}
            onClick={close}
          >
            {t(item.label)}
          </Link>
        ))}
        <Link
          className={`button button-primary ${styles.menuEnter}`}
          href={entry.href}
          onClick={close}
        >
          {t(entry.label)}
        </Link>
      </nav>
    </>
  );
}
