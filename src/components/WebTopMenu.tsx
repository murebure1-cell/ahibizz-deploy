"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { HeaderAccess } from "../lib/header-access";
import { navigation, webMenuCurrent, webMenuDestinations } from "../lib/header-navigation";
import { Icon } from "./Icon";
import { useT } from "./i18n/LocaleProvider";

/**
 * The web top menu (from 1000px, drawing of 2026-12-23): the places open to everyone, as words in
 * the bar. Below 1000px it is not shown (globals.css) and the dock stays.
 * `static` is the server-rendered stand-in until the address's query can be read.
 */
type MenuProps = { access: HeaderAccess; administration: boolean };

export function WebTopMenu({
  access,
  administration = false,
  static: isStatic = false,
}: {
  access: HeaderAccess;
  /** The separate administration account: the administration in place of its own messages. */
  administration?: boolean;
  static?: boolean;
}) {
  return isStatic ? (
    <StaticMenu access={access} administration={administration} />
  ) : (
    <LiveMenu access={access} administration={administration} />
  );
}

function StaticMenu(props: MenuProps) {
  const pathname = usePathname();
  return <MenuLinks {...props} current={webMenuCurrent(pathname, new URLSearchParams())} />;
}

function LiveMenu(props: MenuProps) {
  const pathname = usePathname();
  const search = useSearchParams();
  return (
    <MenuLinks
      {...props}
      current={webMenuCurrent(pathname, new URLSearchParams(search?.toString()))}
    />
  );
}

function MenuLinks({ access, administration, current }: MenuProps & { current: string | null }) {
  const t = useT();
  return (
    <nav className="header-nav" aria-label={t("Glavni meni")} data-design="web-menu">
      {webMenuDestinations(access, administration).map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          className="header-nav-link"
          aria-current={current === href ? "page" : undefined}
        >
          {t(label)}
        </Link>
      ))}
    </nav>
  );
}

/**
 * The place chip on the right of the web bar: the place the visitor chose in this address, or
 * "Sve lokacije". It never names a location the visitor did not give; it leads to search.
 */
export function WebPlaceChip({ static: isStatic = false }: { static?: boolean }) {
  return isStatic ? <PlaceChipLink place={null} /> : <LivePlaceChip />;
}

function LivePlaceChip() {
  const search = useSearchParams();
  const place = search?.get("mjesto")?.trim().slice(0, 60) || null;
  return <PlaceChipLink place={place} />;
}

function PlaceChipLink({ place }: { place: string | null }) {
  const t = useT();
  const label = place ?? t("Sve lokacije");
  return (
    <Link
      className="header-place"
      href={
        place ? `${navigation.search}?${new URLSearchParams({ mjesto: place })}` : navigation.search
      }
      prefetch={false}
      aria-label={t("Mjesto: {place}", { place: label })}
    >
      <Icon name="pin" aria-hidden="true" />
      <span dir="auto">{label}</span>
    </Link>
  );
}

/** Up to two initials for the avatar button, from the account's name. */
export function accountInitials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "");
  return letters.join("").toUpperCase();
}
