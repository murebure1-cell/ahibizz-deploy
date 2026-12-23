"use client";

import { type KeyboardEvent, useRef } from "react";
import { msg } from "../../lib/i18n/translate";
import { useT } from "../i18n/LocaleProvider";
import { phFullMegaphone, phFullPlay, phFullStorefront } from "../ph-full-icons";
import { Ph } from "../ui/Panel";
import styles from "./profile-tabs.module.css";

export const profileTabs = ["businesses", "analytics", "promotion", "reels"] as const;
export type ProfileTab = (typeof profileTabs)[number];

const names: Record<ProfileTab, string> = {
  businesses: msg("Djelatnosti"),
  analytics: msg("Analitika"),
  promotion: msg("Isticanje"),
  reels: msg("Reels"),
};

/** Each tab carries its own small moving scene; they take turns, one at a time. */
const scenes: Record<ProfileTab, React.ReactNode> = {
  businesses: (
    <span className={styles.hop}>
      <Ph icon={phFullStorefront} size={36} />
    </span>
  ),
  analytics: (
    <span className={styles.equalizer}>
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  ),
  promotion: (
    <span className={styles.horn}>
      <i />
      <i />
      <span>
        <Ph icon={phFullMegaphone} size={37} />
      </span>
    </span>
  ),
  reels: (
    <span className={styles.disc}>
      <svg
        width="40"
        height="40"
        viewBox="0 0 40 40"
        fill="none"
        strokeWidth="4"
        aria-hidden="true"
      >
        <circle cx="20" cy="20" r="17.5" stroke="rgb(255 255 255 / 0.35)" />
        <circle
          cx="20"
          cy="20"
          r="17.5"
          stroke="#fff"
          strokeLinecap="round"
          strokeDasharray="74 110"
          transform="rotate(-90 20 20)"
        />
      </svg>
      <span>
        <Ph icon={phFullPlay} size={19} />
      </span>
    </span>
  ),
};

/** The four loud tabs of an owner's profile (drawing "Tabovi na profilu", 2026-12-23). */
export function ProfileTabs({ tab, onTab }: { tab: ProfileTab; onTab: (tab: ProfileTab) => void }) {
  const t = useT();
  const list = useRef<HTMLDivElement>(null);
  function move(event: KeyboardEvent) {
    const at = profileTabs.indexOf(tab);
    const step = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
    const next =
      event.key === "ArrowRight"
        ? at + step
        : event.key === "ArrowLeft"
          ? at - step
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? 3
              : null;
    if (next === null) return;
    event.preventDefault();
    const chosen = profileTabs[(next + 4) % 4] as ProfileTab;
    onTab(chosen);
    list.current?.querySelector<HTMLElement>(`#profile-tab-${chosen}`)?.focus();
  }
  return (
    <div
      ref={list}
      role="tablist"
      aria-label={t("Moj profil")}
      className={styles.tabs}
      onKeyDown={move}
    >
      {profileTabs.map((id) => (
        <button
          key={id}
          id={`profile-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={tab === id}
          aria-controls="profile-panel"
          tabIndex={tab === id ? 0 : -1}
          className={styles.tab}
          data-tab={id}
          onClick={() => onTab(id)}
        >
          <span className={styles.tile}>
            <span className={styles.scene} aria-hidden="true">
              {scenes[id]}
            </span>
            {t(names[id])}
          </span>
        </button>
      ))}
    </div>
  );
}
