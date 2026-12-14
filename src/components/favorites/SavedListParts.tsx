"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { safeBusinessImage, sizedBusinessImage } from "../../lib/public-business";
import {
  createSavedListsApi,
  quotedListName,
  type SavedListSummary,
  savedListLimits,
  savedListName,
  savedListNameLength,
} from "../../lib/saved-lists";
import { publicBusinessView } from "../../server/directory/public-view";
import type { PublicDirectoryBusiness } from "../../server/directory/types";
import { Icon } from "../Icon";
import { useI18n, useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { useFavorites } from "./FavoritesProvider";
import styles from "./favorites.module.css";

/** The first photographs of a list's businesses, as the square of its tile. */
export function listImages(preview: PublicDirectoryBusiness[]) {
  return preview
    .map((item) => {
      const business = publicBusinessView(item, []);
      return safeBusinessImage(business.image)?.src ?? safeBusinessImage(business.logo)?.src;
    })
    .filter((src): src is string => Boolean(src))
    .slice(0, 4);
}

/** The square of a list's tile: up to four photographs, or a heart while it has none. */
export function ListCollage({ images }: { images: string[] }) {
  return (
    <span className={styles.collage} data-count={images.length} aria-hidden="true">
      {images.length ? (
        images.map((src) => (
          <Image
            key={src}
            src={sizedBusinessImage(src, 480)}
            alt=""
            width={240}
            height={240}
            unoptimized
          />
        ))
      ) : (
        <Icon name="heart" />
      )}
    </span>
  );
}

export function useListCount() {
  const t = useT();
  return (count: number) =>
    t(
      bosnianForm(
        count,
        msg("{count} djelatnost"),
        msg("{count} djelatnosti"),
        msg("{count} djelatnosti"),
      ),
      { count },
    );
}

/** A list's tile as a button (in "Sačuvaj u listu"): the square, the name, the count. */
export function ListTileButton({
  list,
  onChoose,
  disabled,
}: {
  list: SavedListSummary;
  onChoose: () => void;
  disabled?: boolean;
}) {
  const count = useListCount();
  return (
    <button
      type="button"
      className={styles.collection}
      onClick={onChoose}
      disabled={disabled}
      aria-label={`${list.name}, ${count(list.count)}`}
    >
      <ListCollage images={listImages(list.preview)} />
      <strong dir="auto" aria-hidden="true">
        {list.name}
      </strong>
      <small aria-hidden="true">{count(list.count)}</small>
    </button>
  );
}

/**
 * The name of a list, as drawn (Nova lista): the field with its count of characters and "Vidiš
 * je samo ti.", then "Očisti" and the one button. Enter submits.
 */
export function ListNameForm({
  initial = "",
  submit,
  busy,
  error,
  onSubmit,
}: {
  initial?: string;
  submit: string;
  busy: boolean;
  error: string;
  onSubmit: (name: string) => void;
}) {
  const t = useT();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
  const [missing, setMissing] = useState(false);
  // The field takes the keyboard once the sheet has come up.
  useEffect(() => {
    const timer = window.setTimeout(() => field.current?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(timer);
  }, []);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const name = savedListName(value);
    if (!name) {
      setMissing(true);
      field.current?.focus();
      return;
    }
    onSubmit(name);
  };
  const message = missing ? t("Upiši naziv liste.") : error;
  return (
    <form className={styles.nameForm} onSubmit={send} noValidate>
      <div className="ui-field">
        <label htmlFor={`${id}-name`}>{t("Naziv liste")}</label>
        <input
          ref={field}
          id={`${id}-name`}
          className="ui-input"
          type="text"
          dir="auto"
          autoComplete="off"
          maxLength={savedListLimits.name * 2}
          value={value}
          aria-invalid={Boolean(message) || undefined}
          aria-describedby={`${id}-help${message ? ` ${id}-error` : ""}`}
          onChange={(event) => {
            setValue(event.target.value);
            setMissing(false);
          }}
        />
        <span className={`ui-field-help ${styles.nameHelp}`} id={`${id}-help`}>
          <span>{t("Vidiš je samo ti.")}</span>
          <bdi
            data-over={savedListNameLength(value.trim()) > savedListLimits.name || undefined}
          >{`${savedListNameLength(value.trim())}/${savedListLimits.name}`}</bdi>
        </span>
        {message && (
          <span className="ui-field-error" id={`${id}-error`} role="alert">
            {message}
          </span>
        )}
      </div>
      <div className={styles.sheetFoot}>
        <button
          type="button"
          className="button-link"
          disabled={!value || busy}
          onClick={() => {
            setValue("");
            setMissing(false);
            field.current?.focus();
          }}
        >
          {t("Očisti")}
        </button>
        <button
          type="submit"
          className="button button-ink"
          aria-disabled={!value.trim() || busy || undefined}
        >
          {submit}
        </button>
      </div>
    </form>
  );
}

/**
 * "Obriši listu „…”?" as drawn (prototype v5): what happens in two sentences, "Zadrži listu" and
 * the red "Obriši listu". The list and its order go; its businesses stay saved (DEFINICIJA, part 7),
 * so the first sentence says that instead of the prototype's "uklanjaju iz tvog sačuvanog".
 */
export function ConfirmDeleteList({
  list,
  accountId,
  onClose,
  onDeleted,
  afterHref,
}: {
  list: { id: string; name: string } | null;
  accountId: string;
  onClose: () => void;
  onDeleted?: () => void;
  /** Where to go once it is gone (from the list itself, back to Sačuvano). */
  afterHref?: string;
}) {
  const t = useT();
  const { locale } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const favorites = useFavorites();
  const api = useMemo(() => createSavedListsApi(), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(list);
  // The sheet keeps the name it was opened with while it closes.
  const id = list?.id;
  const name = list?.name;
  useEffect(() => {
    if (id && name) {
      setShown({ id, name });
      setError("");
    }
  }, [id, name]);
  async function remove() {
    if (!list || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.remove(list.id, accountId);
      toast(t("Lista je obrisana."));
      favorites?.touch();
      onClose();
      onDeleted?.();
      if (afterHref) router.replace(afterHref, { scroll: false });
    } catch {
      setError(t("Lista nije obrisana. Pokušaj ponovo."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      open={Boolean(list)}
      onClose={onClose}
      title={shown ? t("Obriši listu {lista}?", { lista: quotedListName(shown.name, locale) }) : ""}
      closeLabel={t("Zatvori")}
    >
      <div className={styles.confirm}>
        <p>{t("Djelatnosti iz nje ostaju sačuvane, samo više nisu u ovoj listi.")}</p>
        <p>{t("Ova radnja se ne može poništiti.")}</p>
        {error && (
          <p className="ui-field-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className={styles.sheetFoot}>
        <button type="button" className="button-link" onClick={onClose}>
          {t("Zadrži listu")}
        </button>
        <button
          type="button"
          className="button button-danger"
          aria-disabled={busy || undefined}
          onClick={() => void remove()}
        >
          {t("Obriši listu")}
        </button>
      </div>
    </Sheet>
  );
}
