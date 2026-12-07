"use client";

import { useState } from "react";
import { useT } from "../i18n/LocaleProvider";

/** Copies a post's text; where the clipboard refuses, the text stays selectable beside it. */
export function CopyPostText({ text, className }: { text: string; className: string }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  return (
    <button
      className={className}
      type="button"
      onClick={() =>
        navigator.clipboard
          ?.writeText(text)
          .then(() => setState("copied"))
          .catch(() => setState("manual")) ?? setState("manual")
      }
    >
      {state === "copied"
        ? t("Kopirano")
        : state === "manual"
          ? t("Označi tekst i kopiraj ga")
          : t("Kopiraj tekst")}
    </button>
  );
}
