"use client";

import { useEffect, useRef, useState } from "react";
import {
  createModerationAdminApi,
  type InspectorChoice,
  type ModerationRule,
  moderationLimits,
  moderationRuleIds,
  moderationRules,
} from "../../lib/moderation";
import { useI18n } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { idempotencyKey, moderationErrorText } from "./errors";
import styles from "./moderation.module.css";

const api = createModerationAdminApi();

/** What the inspector is sent to: the business, the rule, and the report beside the task. */
export type InspectionTarget = {
  businessTitle: string;
  city: string | null;
  rule: ModerationRule;
  /** The reporter's own words, shown to the administration only; never copied into the task. */
  report: string;
};

/**
 * "Pošalji inspektora": an inspector (those covering the business's city first), the rule and
 * the task. The task starts empty and is written by the administration in its own words: a
 * report can name its author, and the inspector never learns who reported. The report is shown
 * beside it, read only, marked as not sent.
 */
export function SendInspector({
  target,
  onClose,
  onSend,
  onSent,
}: {
  target: InspectionTarget | null;
  onClose: () => void;
  /** Sends the inspector with what was chosen here; a refusal is said in the sheet. */
  onSend: (input: {
    rule: ModerationRule;
    brief: string;
    inspectorId: string;
    idempotencyKey: string;
  }) => Promise<unknown>;
  onSent: () => void;
}) {
  const { t } = useI18n();
  const [inspectors, setInspectors] = useState<InspectorChoice[] | null>(null);
  const [inspector, setInspector] = useState("");
  const [rule, setRule] = useState<ModerationRule>("other");
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef("");
  useEffect(() => {
    if (!target) return;
    key.current = idempotencyKey();
    setRule(target.rule);
    setBrief("");
    setInspector("");
    setError("");
    setInspectors(null);
    let current = true;
    api
      .inspectors(target.city)
      .then((found) => {
        if (!current) return;
        setInspectors(found);
        if (found[0]?.matches) setInspector(found[0].id);
      })
      .catch((failure) => current && setError(moderationErrorText(failure)));
    return () => {
      current = false;
    };
  }, [target]);
  const length = Array.from(brief.trim()).length;
  const ready =
    Boolean(inspector) &&
    length >= moderationLimits.brief[0] &&
    length <= moderationLimits.brief[1] &&
    !busy;
  async function send() {
    if (!target || !ready) return;
    setBusy(true);
    setError("");
    try {
      await onSend({
        rule,
        brief: brief.trim(),
        inspectorId: inspector,
        idempotencyKey: key.current,
      });
      onSent();
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      open={target !== null}
      onClose={onClose}
      title={t("Pošalji inspektora")}
      closeLabel={t("Zatvori")}
    >
      {target && (
        <form
          className={styles.sheetForm}
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <p className={styles.sheetText}>
            <b dir="auto">{target.businessTitle}</b>
            {target.city && (
              <>
                {" · "}
                <bdi>{target.city}</bdi>
              </>
            )}
          </p>
          <fieldset className={styles.field}>
            <legend>{t("Inspektor")}</legend>
            {inspectors === null && !error && <small>{t("Učitavanje…")}</small>}
            {inspectors?.length === 0 && (
              <small>{t("Još nema inspektora. Dodaj ih u Inspektori.")}</small>
            )}
            {inspectors && inspectors.length > 0 && (
              <div className={styles.chips}>
                {inspectors.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    aria-pressed={inspector === choice.id}
                    onClick={() => setInspector(choice.id)}
                  >
                    <bdi>{choice.name}</bdi>
                    {choice.areas.length > 0 && (
                      <>
                        {" · "}
                        <bdi>{choice.areas.join(", ")}</bdi>
                      </>
                    )}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
          <fieldset className={styles.field}>
            <legend>{t("Koje pravilo")}</legend>
            <div className={styles.chips}>
              {moderationRuleIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={rule === id}
                  onClick={() => setRule(id)}
                >
                  {t(moderationRules[id])}
                </button>
              ))}
            </div>
          </fieldset>
          {target.report.trim() && (
            <blockquote className={styles.quote}>
              <small>{t("Iz prijave, ne ide inspektoru")}</small>
              <p dir="auto">{target.report}</p>
            </blockquote>
          )}
          <div className={styles.field}>
            <label htmlFor="inspection-brief">{t("Zadatak za inspektora")}</label>
            <textarea
              id="inspection-brief"
              rows={4}
              maxLength={moderationLimits.brief[1]}
              value={brief}
              onChange={(event) => setBrief(event.target.value)}
            />
            <small>
              {t("Inspektor čita ovaj zadatak tačno kako je napisan.")}{" "}
              {t("Inspektor ne vidi ko je poslao prijavu.")}
            </small>
          </div>
          {error && (
            <p className={styles.alert} role="alert">
              {t(error)}
            </p>
          )}
          <button
            type="submit"
            className={`${styles.button} ${styles.wide}`}
            data-kind="main"
            disabled={!ready}
          >
            {busy ? t("Šaljem…") : t("Pošalji")}
          </button>
        </form>
      )}
    </Sheet>
  );
}
