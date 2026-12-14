"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import screen from "./screen.module.css";
import styles from "./sub-screen.module.css";

/**
 * A screen one level under a list (fifth version, prototype "glava" and "naslov"): a round way
 * back at the top, whose small title appears once the large one has scrolled away, the large
 * title with a muted line under it, the content, and an optional foot that stays at the bottom
 * with the screen's one action. Under one business it hides the tab bar, as on that business's
 * own screen (navigation/tab-bar.module.css).
 */
export function SubScreen({
  title,
  small,
  intro,
  onBack,
  backHref,
  backDisabled = false,
  end,
  foot,
  hidesTabBar = true,
  children,
}: {
  title: string;
  /** The top row's title once the large one has scrolled away, when it differs from it. */
  small?: string;
  intro?: ReactNode;
  /** The way back as a button; `backHref` makes it a link instead. */
  onBack?: () => void;
  backHref?: string;
  backDisabled?: boolean;
  /** A control at the end of the top row. */
  end?: ReactNode;
  foot?: ReactNode;
  hidesTabBar?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const heading = useRef<HTMLHeadingElement>(null);
  const [titled, setTitled] = useState(false);
  useEffect(() => {
    const element = heading.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      setTitled(entry ? !entry.isIntersecting : false),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const back = backHref ? (
    <Link
      href={backHref}
      className={`${screen.round} ${styles.back}`}
      aria-label={t("Nazad")}
      prefetch={false}
    >
      <Icon name="chevron" className={styles.backIcon} />
    </Link>
  ) : (
    <button
      type="button"
      className={`${screen.round} ${styles.back}`}
      aria-label={t("Nazad")}
      disabled={backDisabled}
      onClick={onBack}
    >
      <Icon name="chevron" className={styles.backIcon} />
    </button>
  );
  return (
    <section
      className={styles.sub}
      data-hides-tab-bar={hidesTabBar ? "" : undefined}
      data-design="sub-screen"
    >
      <header className={styles.head} data-titled={titled || undefined}>
        {back}
        <p className={styles.small} aria-hidden="true">
          {small ?? title}
        </p>
        <div className={styles.end}>{end}</div>
      </header>
      <h1 ref={heading} className={screen.big} tabIndex={-1}>
        {title}
      </h1>
      {intro && <p className={styles.intro}>{intro}</p>}
      <div className={styles.body}>{children}</div>
      {foot && <SubFoot>{foot}</SubFoot>}
    </section>
  );
}

/**
 * The foot of a sub-screen, for a form that keeps its buttons inside: the line on what happens
 * with what is sent, and the action.
 */
export function SubFoot({ info, children }: { info?: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.foot}>
      {info && <p className={styles.footInfo}>{info}</p>}
      {children}
    </div>
  );
}
