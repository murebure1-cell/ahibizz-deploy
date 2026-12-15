"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { canShareTransition, isPlainClick, openWithSharedCover } from "../../lib/view-transition";

/**
 * A link from a directory card to its business page. A plain click opens the page with the
 * card's photo growing into the cover (AnimKartica); everything else is an ordinary link. Its
 * page is prefetched on hover and focus, so it is usually there within the short frozen wait.
 * It runs its own motion, so the ordinary page change leaves it alone.
 */
export function BusinessLink({
  businessId,
  href,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & { businessId: string; href: string }) {
  const router = useRouter();
  return (
    <Link
      {...props}
      data-vt-own=""
      href={href}
      onPointerEnter={(event) => {
        props.onPointerEnter?.(event);
        if (props.prefetch !== false && canShareTransition()) router.prefetch(href);
      }}
      onFocus={(event) => {
        props.onFocus?.(event);
        if (props.prefetch !== false && canShareTransition()) router.prefetch(href);
      }}
      onClick={(event) => {
        onClick?.(event);
        if (!isPlainClick(event, event.currentTarget.getAttribute("target"))) return;
        if (!canShareTransition()) return;
        const source = event.currentTarget
          .closest('[data-design="directory-card"]')
          ?.querySelector<HTMLElement>("[data-vt-source]");
        if (!source) return;
        event.preventDefault();
        openWithSharedCover({ businessId, href, source, navigate: (to) => router.push(to) });
      }}
    />
  );
}
