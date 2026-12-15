"use client";

import { useEffect } from "react";

/**
 * The tab's title on a "not found" screen. A page that calls notFound() has already set its own
 * title (e.g. "Ahi krediti"), which Next keeps; this replaces it once the screen is shown.
 */
export function NotFoundTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = `${title} | AhiBizz`;
  }, [title]);
  return null;
}
