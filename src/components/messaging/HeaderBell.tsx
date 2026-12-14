"use client";

import Link from "next/link";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { UnreadDot } from "../account/UnreadDot";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./header-bell.module.css";

/**
 * The bell in a screen's own head (prototype v5: Poruke and Profil on a phone, where the site
 * header is hidden): a soft round button to Obavijesti with the unread dot in its corner. Any
 * screen head can place it; it reads the unread state itself.
 */
export function HeaderBell({ className }: { className?: string }) {
  const t = useT();
  return (
    <Link
      className={`ui-round ${styles.bell}${className ? ` ${className}` : ""}`}
      data-look="soft"
      href={accountShortcuts.notifications}
      prefetch={false}
      aria-label={t("Obavijesti")}
    >
      <Icon name="bell" />
      <UnreadDot placement="corner" />
    </Link>
  );
}
