"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { authReturnLinks } from "../../lib/auth-return";
import { favoriteId } from "../../lib/favorites";
import { createSavedListsApi, quotedListName } from "../../lib/saved-lists";
import { Icon } from "../Icon";
import { useI18n, useT } from "../i18n/LocaleProvider";
import { useToast } from "../ui/Toast";
import { useFavorites } from "./FavoritesProvider";
import styles from "./favorites.module.css";
import { type ChosenList, SaveToList } from "./SaveToList";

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
  const { locale } = useI18n();
  const context = useFavorites(),
    register = context?.register,
    account = context?.account,
    touch = context?.touch;
  const toast = useToast();
  // A save started from this button is confirmed once the server has it.
  const pressed = useRef(false);
  // The list chosen in "Sačuvaj u listu": the business goes into it once it is saved.
  const chosen = useRef<ChosenList>(null);
  const [choosing, setChoosing] = useState(false);
  // The sheet is made on the first tap and stays, so a page of cards carries no dialogs.
  const [sheet, setSheet] = useState(false);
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
    const list = chosen.current,
      accountId = account?.();
    chosen.current = null;
    if (!list || !accountId) {
      toast(t("Sačuvano."));
      return;
    }
    createSavedListsApi()
      .add(list.id, businessId, accountId)
      .then(() => {
        toast(t("Sačuvano u listi {lista}", { lista: quotedListName(list.name, locale) }));
        touch?.();
      })
      .catch(() => toast(t("Djelatnost je sačuvana, ali nije dodana u listu.")));
  }, [saved, toast, t, account, touch, businessId, locale]);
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
          // As drawn: an empty heart asks for the list first; a full one is taken off at once,
          // and with it the business leaves its list (server/favorites/service.ts).
          if (!state?.saved) {
            setSheet(true);
            setChoosing(true);
            return;
          }
          pressed.current = false;
          toggle(businessId);
          toast(t("Uklonjeno iz sačuvanih."));
        }}
      >
        {icon}
        {!compact && (error ? t("Provjeri") : state?.saved ? t("Sačuvano") : t("Sačuvaj"))}
      </button>
      {sheet &&
        createPortal(
          <SaveToList
            open={choosing}
            accountId={account?.()}
            onClose={() => setChoosing(false)}
            onChoose={(list) => {
              setChoosing(false);
              if (state?.saved) return;
              chosen.current = list;
              pressed.current = true;
              heart.current?.setAttribute("data-pop", "heart");
              toggle(businessId);
            }}
          />,
          document.body,
        )}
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
