"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { previousIs } from "../../lib/back-navigation";

/**
 * A way back that is a real link (no script, middle click, screen readers) but steps back in the
 * history when its target is the page shown just before, so the back gesture does not loop.
 */
export function BackLink({
  href,
  className,
  children,
  ...rest
}: {
  href: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    if (!previousIs(href) || window.history.length < 2) return;
    event.preventDefault();
    window.history.back();
  }
  return (
    <Link
      href={href}
      className={className}
      prefetch={false}
      onClick={onClick}
      data-vt-step="back"
      {...rest}
    >
      {children}
    </Link>
  );
}
