"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ListView } from "../../lib/admin-list";

/**
 * A list whose filter, words and page are its address: `show` changes them in place, so the list
 * stays one step of the browser's history. `words` are what stands in the search field.
 */
export function useListView<View extends ListView>(
  read: (params: URLSearchParams) => View,
  path: (view: View) => string,
) {
  const view = read(new URLSearchParams(useSearchParams()?.toString() ?? ""));
  const [words, setWords] = useState(view.q);
  // The words last put into the address: another address (the menu, Back) changes the field too.
  const applied = useRef(view.q);
  function show(next: Partial<View>) {
    const now = read(new URLSearchParams(window.location.search));
    window.history.replaceState(null, "", path({ ...now, page: 1, ...next }));
  }
  useEffect(() => {
    if (view.q === applied.current) return;
    applied.current = view.q;
    setWords(view.q);
  }, [view.q]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only typing starts the wait.
  useEffect(() => {
    const q = words.trim();
    if (q === applied.current) return;
    const typed = setTimeout(() => {
      applied.current = q;
      show({ q } as Partial<View>);
    }, 300);
    return () => clearTimeout(typed);
  }, [words]);
  return { view, show, words, setWords };
}
