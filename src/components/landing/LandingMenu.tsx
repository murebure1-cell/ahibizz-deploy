"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type LandingMenuItem,
  landingMenu,
  landingMenuGroup,
  landingPaths,
} from "../../lib/landing";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./landing.module.css";

/**
 * The landing pages' menu. On a wide screen the anchors stand in the header and the three AHI
 * pages open under one "AHI" button; on a narrow one the menu button opens everything as a
 * panel under the header, the AHI pages under their own heading. Both say whether they are
 * open (aria-expanded). A link, Escape or a press outside closes them. On a phone the header
 * keeps the main button, so the panel ends with "Prijava" for a guest. The Play edition's menu
 * has no AHI pages (landingMenu), so it draws no AHI button either.
 */
export function LandingMenu({ onLanding, signedIn }: { onLanding: boolean; signedIn: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [ahiOpen, setAhiOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const ahiToggle = useRef<HTMLButtonElement>(null);
  const ahiList = useRef<HTMLUListElement>(null);

  const items = landingMenu(onLanding, signedIn);
  const anchors = items.filter((item) => item.group !== "ahi");
  const pages = items.filter((item) => item.group === "ahi");

  useEffect(() => {
    if (!open && !ahiOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (ahiOpen) {
        setAhiOpen(false);
        ahiToggle.current?.focus();
        return;
      }
      setOpen(false);
      toggle.current?.focus();
    };
    const onOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      const target = event.target;
      const inside = (element: HTMLElement | null) => element?.contains(target) ?? false;
      if (ahiOpen && !inside(ahiList.current) && !inside(ahiToggle.current)) setAhiOpen(false);
      if (open && !inside(panel.current) && !inside(toggle.current)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onOutside);
    };
  }, [open, ahiOpen]);

  const close = () => {
    setOpen(false);
    setAhiOpen(false);
  };
  const link = (item: LandingMenuItem) => (
    <Link
      key={item.href}
      href={item.href}
      aria-current={item.href === pathname ? "page" : undefined}
      onClick={close}
    >
      {t(item.label)}
    </Link>
  );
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
        {anchors.map(link)}
        {pages.length > 0 && (
          <div className={styles.menuGroup} data-open={ahiOpen || undefined}>
            <button
              ref={ahiToggle}
              type="button"
              className={styles.menuGroupToggle}
              aria-expanded={ahiOpen}
              aria-controls="landing-menu-ahi"
              onClick={() => setAhiOpen((value) => !value)}
            >
              {landingMenuGroup}
              <Icon name="chevron" />
            </button>
            <span className={styles.menuGroupHeading} aria-hidden="true">
              {landingMenuGroup}
            </span>
            <ul
              ref={ahiList}
              id="landing-menu-ahi"
              className={styles.menuGroupList}
              aria-label={landingMenuGroup}
            >
              {pages.map((item) => (
                <li key={item.href}>{link(item)}</li>
              ))}
            </ul>
          </div>
        )}
        {!signedIn && (
          <Link
            className={`button ${styles.ghost} ${styles.menuSignIn}`}
            href={landingPaths.signIn}
            onClick={close}
          >
            {t("Prijava")}
          </Link>
        )}
      </nav>
    </>
  );
}
