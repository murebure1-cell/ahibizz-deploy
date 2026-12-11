"use client";
import { useEffect, useMemo, useState } from "react";
import {
  createSavedListsApi,
  type SavedListSummary,
  SavedListsClientError,
  savedListLimits,
} from "../../lib/saved-lists";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import styles from "./favorites.module.css";
import { ListNameForm, ListTileButton } from "./SavedListParts";

export type ChosenList = { id: string; name: string } | null;

/**
 * "Sačuvaj u listu" (prototype v5, Airbnb's "Save to wishlist"): the account's lists as tiles and
 * "Napravi novu listu" under them, which turns the sheet into "Nova lista". Choosing a list (or a
 * new one) hands it back; the heart then saves the business and puts it into that list. When the
 * lists cannot be read, the business can still be saved without one.
 */
export function SaveToList({
  open,
  accountId,
  onChoose,
  onClose,
}: {
  open: boolean;
  accountId: string | undefined;
  onChoose: (list: ChosenList) => void;
  onClose: () => void;
}) {
  const t = useT();
  const api = useMemo(() => createSavedListsApi(), []);
  const [lists, setLists] = useState<SavedListSummary[] | "error" | null>(null);
  const [step, setStep] = useState<"lists" | "new">("lists");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setStep("lists");
    setError("");
    if (!accountId) {
      setLists("error");
      return;
    }
    const controller = new AbortController();
    setLists(null);
    api
      .overview(accountId, controller.signal)
      .then((value) => setLists(value.lists))
      .catch(() => {
        if (!controller.signal.aborted) setLists("error");
      });
    return () => controller.abort();
  }, [open, accountId, api]);

  async function create(name: string) {
    if (!accountId) return;
    setBusy(true);
    setError("");
    try {
      const made = await api.create(name, accountId);
      if (!made.listId) throw new Error("no_list");
      onChoose({ id: made.listId, name });
    } catch (failure) {
      setError(
        failure instanceof SavedListsClientError && failure.code === "SAVED_LIST_LIMIT"
          ? t("Imaš {count} lista, koliko ih AhiBizz najviše čuva. Obriši jednu pa napravi novu.", {
              count: savedListLimits.lists,
            })
          : t("Lista nije napravljena. Pokušaj ponovo."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={step === "new" ? t("Nova lista") : t("Sačuvaj u listu")}
      closeLabel={t("Zatvori")}
    >
      {step === "new" ? (
        <>
          {lists !== "error" && (
            <button type="button" className={styles.sheetBack} onClick={() => setStep("lists")}>
              {t("Nazad na liste")}
            </button>
          )}
          <ListNameForm submit={t("Napravi")} busy={busy} error={error} onSubmit={create} />
        </>
      ) : (
        <div className={styles.saveToList}>
          {lists === "error" ? (
            <p className={styles.sheetText} role="alert">
              {t("Liste trenutno nisu dostupne.")}
            </p>
          ) : lists === null ? (
            <p className={styles.sheetText} aria-live="polite">
              {t("Učitavam liste…")}
            </p>
          ) : lists.length ? (
            <ul className={styles.collections} data-place="sheet">
              {lists.map((list) => (
                <li key={list.id}>
                  <ListTileButton
                    list={list}
                    onChoose={() => onChoose({ id: list.id, name: list.name })}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.sheetText}>
              {t("Još nemaš nijednu listu. Napravi prvu i sačuvaj djelatnost u nju.")}
            </p>
          )}
          <div className={styles.sheetFoot} data-full="">
            {lists === "error" ? (
              <button type="button" className="button button-ink" onClick={() => onChoose(null)}>
                {t("Sačuvaj bez liste")}
              </button>
            ) : (
              <button
                type="button"
                className="button button-ink"
                disabled={lists === null}
                onClick={() => setStep("new")}
              >
                {t("Napravi novu listu")}
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
