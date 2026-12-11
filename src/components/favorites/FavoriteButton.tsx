"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { authReturnLinks } from "../../lib/auth-return";
import { favoriteId } from "../../lib/favorites";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { useToast } from "../ui/Toast";
import { useFavorites } from "./FavoritesProvider";
import styles from "./favorites.module.css";

export function FavoriteButton({
  businessId,
  title,
  compact = false,
  look,
}: {
  businessId: string;
  title: string;
  compact?: boolean;
  /**
   * The fifth version (prototype v5): "heart" is the bare heart over a card's photo (white
   * outline, filled in the accent once saved); "round" is the white circle over the profile's
   * cover. A compact button without a look keeps the bare heart.
   */
  look?: "heart" | "round";
}) {
  const t = useT();
  const context = useFavorites(),
    register = context?.register;
  const toast = useToast();
  // A save started from this button is confirmed once the server has it.
  const pressed = useRef(false);
  const heart = useRef<HTMLSpanElement>(null);
  const saved = Boolean(context?.states.get(businessId)?.saved),
    failed = Boolean(context?.errors.get(businessId));
  useEffect(() => {
    if (register && favoriteId(businessId)) return register(businessId);
  }, [register, businessId]);
  useEffect(() => {
    if (failed) pressed.current = false;
  }, [failed]);
  useEffect(() => {
    if (!pressed.current || !saved) return;
    pressed.current = false;
    toast(t("Sačuvano."));
  }, [saved, toast, t]);
  if (!context || !favoriteId(businessId)) return null;
  const { states, status, errors, busy, refresh, toggle, retry } = context,
    state = states.get(businessId),
    error = errors.get(businessId);
  const label = error
    ? t("Provjeri sačuvani profil")
    : state?.saved
      ? t("Ukloni iz sačuvanih")
      : t("Sačuvaj profil");
  // AnimDodiri dd-fill: the filled heart lies over the outline and fades in or out. A tap that
  // saves also pops it once (the fifth version, data-pop in motion.css).
  const icon = (
    <span
      ref={heart}
      className={styles.icon}
      data-filled={Boolean(state?.saved)}
      onAnimationEnd={(event) => {
        if (event.animationName === "ahibizz-heart-pop")
          event.currentTarget.removeAttribute("data-pop");
      }}
    >
      <Icon name="heart" />
      <Icon name="heart" fill="currentColor" data-fill="" />
    </span>
  );
  if (status === "anonymous")
    return (
      <Link
        className={styles.button}
        data-compact={compact}
        data-look={compact ? (look ?? "heart") : undefined}
        id={compact ? undefined : "sacuvaj"}
        href={authReturnLinks(`/djelatnosti/${businessId}#sacuvaj`).login}
        title={t("Prijavi se i sačuvaj profil")}
        aria-label={`${t("Prijavi se i sačuvaj")} — ${title}`}
      >
        {icon}
        {!compact && t("Sačuvaj")}
      </Link>
    );
  return (
    <span className={styles.control} data-compact={compact} id={compact ? undefined : "sacuvaj"}>
      <button
        className={styles.button}
        data-compact={compact}
        data-look={compact ? (look ?? "heart") : undefined}
        data-saved={Boolean(state?.saved)}
        data-press={compact ? "icon" : undefined}
        type="button"
        aria-label={`${label} — ${title}`}
        aria-pressed={Boolean(state?.saved)}
        title={status === "denied" ? t("Sačuvani profili nisu dostupni ovom nalogu") : label}
        disabled={
          busy.has(businessId) ||
          status === "checking" ||
          status === "denied" ||
          (status === "signed" && !state)
        }
        onClick={() => {
          if (error || status === "unavailable") return refresh();
          pressed.current = !state?.saved;
          if (pressed.current) heart.current?.setAttribute("data-pop", "heart");
          toggle(businessId);
        }}
      >
        {icon}
        {!compact && (error ? t("Provjeri") : state?.saved ? t("Sačuvano") : t("Sačuvaj"))}
      </button>
      {error && (
        <span className={styles.error}>
          <span role="alert">{t(error)}</span>
          {error.startsWith("Promjena nije potvrđena.") && (
            <button
              className={styles.recovery}
              type="button"
              disabled={busy.has(businessId)}
              onClick={() => retry(businessId)}
            >
              {t("Ponovi isti pokušaj")}
            </button>
          )}
        </span>
      )}
    </span>
  );
}
