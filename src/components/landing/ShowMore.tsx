"use client";

import { useState } from "react";
import { useT } from "../i18n/LocaleProvider";

/**
 * "Prikaži više" under a list that a phone shortens (prototype vise-dugme): it marks the list
 * with data-all while it is open. The list itself is drawn on the server.
 */
export function ShowMore({ target, className }: { target: string; className?: string }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const toggle = () => {
    const next = !all;
    setAll(next);
    const list = document.getElementById(target);
    if (list) list.toggleAttribute("data-all", next);
  };
  return (
    <button
      type="button"
      className={`button ${className ?? ""}`}
      aria-controls={target}
      aria-expanded={all}
      onClick={toggle}
    >
      {all ? t("Prikaži manje") : t("Prikaži više")}
    </button>
  );
}
