"use client";

import { type FormEvent, type ReactNode, useId, useRef, useState, useTransition } from "react";
import {
  type AppNewsAdmin,
  type AppNewsChrome,
  type AppNewsField,
  type AppNewsInput,
  type AppNewsState,
  appNewsFieldLabels,
  appNewsLimits,
  appNewsLocales,
  appNewsNotices,
  appNewsOtherTarget,
  appNewsTargets,
  appNewsText,
  readAppNewsInput,
} from "../../lib/app-news";
import { isRtl, type Locale, localeNames, locales } from "../../lib/i18n/locales";
import { AppNewsCard, isolatedTitle } from "../app-news/AppNewsCard";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { Note } from "./AdminKit";
import styles from "./app-news-admin.module.css";
import kit from "./kit.module.css";

type Action = (form: FormData) => Promise<void>;
type Asking = "publish" | "withdraw" | "remove";

const letters = (value: string) => Array.from(value.trim()).length;

/**
 * One announcement on its own screen: the Bosnian title and text, the button and where it leads,
 * the last day it is shown and the four translations. "Pregled najave" draws the very sheet the
 * person gets, in each language, from what stands in the form at that moment; it saves nothing.
 * Publishing, withdrawing and deleting a draft are asked once more in a sheet, and the button
 * there is the one that sends the form. A withdrawn announcement is only read.
 */
export function AppNewsForm({
  news,
  state,
  operatorId,
  invalid,
  chrome,
  today,
  save,
  withdraw,
  remove,
}: {
  /** The announcement being changed; null for a new one. */
  news: AppNewsAdmin | null;
  state: AppNewsState | null;
  operatorId: string;
  /** The fields the server refused. */
  invalid: AppNewsField[];
  /** The sheet's own words in every language, for the preview. */
  chrome: Record<Locale, AppNewsChrome>;
  /** Today in Sarajevo, the earliest "Prikazuj do". */
  today: string;
  save: Action;
  withdraw: Action;
  remove: Action;
}) {
  const t = useT();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const listed = news?.button && appNewsTargets.some((each) => each.path === news.button?.target);
  const [choice, setChoice] = useState(
    news?.button ? (listed ? news.button.target : appNewsOtherTarget) : "",
  );
  const [length, setLength] = useState(letters(news?.body ?? ""));
  const [refused, setRefused] = useState<AppNewsField[]>(invalid);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [preview, setPreview] = useState<AppNewsInput | null>(null);
  const [previewLocale, setPreviewLocale] = useState<Locale>("bs");
  const [pending, start] = useTransition();
  const locked = state === "withdrawn";
  const draft = !news || news.status === "draft";
  const bad = (name: AppNewsField) => (refused.includes(name) ? true : undefined);

  /** What stands in the form now, read by the same rule the server reads it with. */
  function read() {
    const element = form.current;
    if (!element) return null;
    const values: Record<string, unknown> = {};
    for (const field of Array.from(element.elements))
      if (
        (field instanceof HTMLInputElement ||
          field instanceof HTMLTextAreaElement ||
          field instanceof HTMLSelectElement) &&
        field.name
      )
        values[field.name] = field.value;
    return readAppNewsInput(values, window.location.origin);
  }
  /** The form's content when every field holds; otherwise the refused fields are shown. */
  function checked(): AppNewsInput | null {
    if (!locked && !form.current?.reportValidity()) return null;
    const result = read();
    if (!result) return null;
    if (result.ok) {
      setRefused([]);
      return result.value;
    }
    setRefused(result.fields);
    // A refused translation is opened, so the field in question is in view.
    for (const part of Array.from(form.current?.querySelectorAll("details") ?? []))
      if (result.fields.includes(part.dataset.locale as AppNewsField)) part.open = true;
    return null;
  }
  const send = (action: Action) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    setAsking(null);
    start(async () => {
      await action(data);
    });
  };

  const shown = preview && appNewsText(preview, previewLocale);
  const untranslated = Boolean(
    preview && previewLocale !== "bs" && !preview.translations[previewLocale],
  );
  return (
    <>
      <form
        ref={form}
        id={`${id}-form`}
        className={`${kit.card} ${styles.form}`}
        onSubmit={(event) => {
          if (checked()) send(save)(event);
          else {
            event.preventDefault();
            setAsking(null);
          }
        }}
      >
        <input type="hidden" name="operator" value={operatorId} />
        {news && <input type="hidden" name="id" value={news.id} />}
        {news && <input type="hidden" name="version" value={news.version} />}
        <fieldset className={styles.fields} disabled={locked || pending}>
          <div className={kit.field}>
            <label className={kit.fieldLabel} htmlFor={`${id}-title`}>
              {t("Naslov")}
            </label>
            <input
              id={`${id}-title`}
              className={kit.input}
              name="title"
              dir="auto"
              required
              minLength={appNewsLimits.title.min}
              maxLength={appNewsLimits.title.max}
              defaultValue={news?.title ?? ""}
              aria-invalid={bad("title")}
            />
          </div>
          <div className={kit.field}>
            <label className={kit.fieldLabel} htmlFor={`${id}-body`}>
              {t("Tekst")}
            </label>
            <textarea
              id={`${id}-body`}
              className={`${kit.input} ${styles.textarea}`}
              name="body"
              dir="auto"
              rows={5}
              required
              minLength={appNewsLimits.body.min}
              maxLength={appNewsLimits.body.max}
              defaultValue={news?.body ?? ""}
              onChange={(event) => setLength(letters(event.target.value))}
              aria-invalid={bad("body")}
              aria-describedby={`${id}-body-hint`}
            />
            <small id={`${id}-body-hint`}>
              {t("Kratko i jasno, najviše {max} znakova. Upisano: {n}", {
                max: appNewsLimits.body.max,
                n: length,
              })}
            </small>
          </div>

          <div className={styles.group}>
            <h2>{t("Dugme")}</h2>
            <p className={kit.quiet}>
              {t("Neobavezno. Dugme vodi samo na stranicu u aplikaciji, nikad na drugu adresu.")}
            </p>
            <div className={styles.pair}>
              <div className={kit.field}>
                <label className={kit.fieldLabel} htmlFor={`${id}-button`}>
                  {t("Tekst dugmeta")}
                </label>
                <input
                  id={`${id}-button`}
                  className={kit.input}
                  name="button"
                  dir="auto"
                  maxLength={appNewsLimits.button.max}
                  defaultValue={news?.button?.label ?? ""}
                  aria-invalid={bad("button")}
                />
              </div>
              <div className={kit.field}>
                <label className={kit.fieldLabel} htmlFor={`${id}-target`}>
                  {t("Kuda vodi dugme")}
                </label>
                <select
                  id={`${id}-target`}
                  className={kit.input}
                  name="target"
                  value={choice}
                  onChange={(event) => setChoice(event.target.value)}
                  aria-invalid={bad("target")}
                >
                  <option value="">{t("Bez dugmeta")}</option>
                  {appNewsTargets.map((each) => (
                    <option key={each.path} value={each.path}>
                      {t(each.label)}
                    </option>
                  ))}
                  <option value={appNewsOtherTarget}>{t("Jedna djelatnost ili članak")}</option>
                </select>
              </div>
            </div>
            {choice === appNewsOtherTarget && (
              <div className={kit.field}>
                <label className={kit.fieldLabel} htmlFor={`${id}-path`}>
                  {t("Link djelatnosti ili članka")}
                </label>
                <input
                  id={`${id}-path`}
                  className={kit.input}
                  name="targetPath"
                  dir="ltr"
                  inputMode="url"
                  maxLength={appNewsLimits.target * 2}
                  defaultValue={news?.button && !listed ? news.button.target : ""}
                  aria-invalid={bad("target")}
                  aria-describedby={`${id}-path-hint`}
                />
                <small id={`${id}-path-hint`}>
                  {t(
                    "Zalijepi link profila djelatnosti ili članka s bloga, kako stoji u aplikaciji.",
                  )}
                </small>
              </div>
            )}
          </div>

          <div className={styles.group}>
            <div className={kit.field}>
              <label className={kit.fieldLabel} htmlFor={`${id}-until`}>
                {t("Prikazuj do")}
              </label>
              <input
                id={`${id}-until`}
                className={`${kit.input} ${styles.date}`}
                name="showsUntil"
                type="date"
                min={draft ? today : undefined}
                defaultValue={news?.showsUntil ?? ""}
                aria-invalid={bad("showsUntil")}
                aria-describedby={`${id}-until-hint`}
              />
              <small id={`${id}-until-hint`}>
                {t(
                  "Neobavezno: posljednji dan prikazivanja, po vremenu u Sarajevu. Bez datuma najava stoji dok je ne povučeš.",
                )}
              </small>
            </div>
          </div>

          <div className={styles.group}>
            <h2>{t("Prijevodi")}</h2>
            <p className={kit.quiet}>
              {t("Neobavezno. Ko nema prijevod na svom jeziku, čita bosanski tekst.")}
            </p>
            {appNewsLocales.map((locale) => {
              const translation = news?.translations[locale];
              const direction = isRtl(locale) ? "rtl" : "ltr";
              return (
                <details
                  key={locale}
                  className={styles.translation}
                  data-locale={locale}
                  open={Boolean(translation) || invalid.includes(locale) || undefined}
                >
                  <summary>
                    <span lang={locale}>{localeNames[locale]}</span>
                    {translation && <small>{t("Upisan")}</small>}
                    <Icon name="chevron" aria-hidden="true" />
                  </summary>
                  <div>
                    <div className={kit.field}>
                      <label className={kit.fieldLabel} htmlFor={`${id}-title-${locale}`}>
                        {t("Naslov")}
                      </label>
                      <input
                        id={`${id}-title-${locale}`}
                        className={kit.input}
                        name={`title_${locale}`}
                        lang={locale}
                        dir={direction}
                        maxLength={appNewsLimits.title.max}
                        defaultValue={translation?.title ?? ""}
                        aria-invalid={bad(locale)}
                      />
                    </div>
                    <div className={kit.field}>
                      <label className={kit.fieldLabel} htmlFor={`${id}-body-${locale}`}>
                        {t("Tekst")}
                      </label>
                      <textarea
                        id={`${id}-body-${locale}`}
                        className={`${kit.input} ${styles.textarea}`}
                        name={`body_${locale}`}
                        lang={locale}
                        dir={direction}
                        rows={4}
                        maxLength={appNewsLimits.body.max}
                        defaultValue={translation?.body ?? ""}
                        aria-invalid={bad(locale)}
                      />
                    </div>
                    <div className={kit.field}>
                      <label className={kit.fieldLabel} htmlFor={`${id}-button-${locale}`}>
                        {t("Tekst dugmeta")}
                      </label>
                      <input
                        id={`${id}-button-${locale}`}
                        className={kit.input}
                        name={`button_${locale}`}
                        lang={locale}
                        dir={direction}
                        maxLength={appNewsLimits.button.max}
                        defaultValue={translation?.button ?? ""}
                        aria-invalid={bad(locale)}
                      />
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        </fieldset>

        {refused.length > 0 && (
          <Note tone="error" icon="warning" role="alert">
            {t(appNewsNotices.provjeri.text)}{" "}
            {refused.map((name) => t(appNewsFieldLabels[name])).join(", ")}.
          </Note>
        )}
        <div className={styles.actions}>
          <button
            type="button"
            className="button"
            disabled={pending}
            onClick={() => {
              const value = checked();
              if (value) setPreview(value);
            }}
          >
            <Icon name="eye" aria-hidden="true" />
            {t("Pregled najave")}
          </button>
          {!locked && (
            <div className={styles.end}>
              <button
                type="submit"
                className={draft ? "button" : "button button-ink"}
                name="intent"
                value="save"
                disabled={pending}
              >
                {draft ? t("Sačuvaj nacrt") : t("Sačuvaj izmjene")}
              </button>
              {draft && (
                <button
                  type="button"
                  className="button button-ink"
                  disabled={pending}
                  onClick={() => {
                    if (checked()) setAsking("publish");
                  }}
                >
                  {t("Objavi najavu")}
                </button>
              )}
            </div>
          )}
        </div>
      </form>

      {news && !locked && (
        <div className={styles.more}>
          {news.status === "published" ? (
            <button
              type="button"
              className={`button ${kit.dangerOutline}`}
              disabled={pending}
              onClick={() => setAsking("withdraw")}
            >
              {t("Povuci najavu")}
            </button>
          ) : (
            <button
              type="button"
              className={`button ${kit.dangerOutline}`}
              disabled={pending}
              onClick={() => setAsking("remove")}
            >
              {t("Obriši nacrt")}
            </button>
          )}
          {/* What the two buttons send: only the announcement and who is asking. */}
          <form id={`${id}-withdraw`} onSubmit={send(withdraw)} hidden>
            <input type="hidden" name="operator" value={operatorId} />
            <input type="hidden" name="id" value={news.id} />
            <input type="hidden" name="version" value={news.version} />
          </form>
          <form id={`${id}-remove`} onSubmit={send(remove)} hidden>
            <input type="hidden" name="operator" value={operatorId} />
            <input type="hidden" name="id" value={news.id} />
          </form>
        </div>
      )}

      <Ask
        open={asking === "publish"}
        onClose={() => setAsking(null)}
        title={t("Objaviti najavu?")}
        text={t(
          "Od objave je svaka prijavljena osoba vidi jednom, kad otvori aplikaciju. Objavljenu najavu možeš izmijeniti ili povući, ali je ne možeš vratiti u nacrt.",
        )}
      >
        <button
          type="submit"
          form={`${id}-form`}
          name="intent"
          value="publish"
          className="button button-ink button-block"
        >
          {t("Objavi najavu")}
        </button>
      </Ask>
      <Ask
        open={asking === "withdraw"}
        onClose={() => setAsking(null)}
        title={t("Povući najavu?")}
        text={t(
          "Najava se odmah prestaje prikazivati. Povučena najava ostaje na spisku i ne može se ponovo objaviti.",
        )}
      >
        <button type="submit" form={`${id}-withdraw`} className="button button-ink button-block">
          {t("Povuci najavu")}
        </button>
      </Ask>
      <Ask
        open={asking === "remove"}
        onClose={() => setAsking(null)}
        title={t("Obrisati nacrt?")}
        text={t("Nacrt se briše trajno, zajedno s prijevodima.")}
      >
        <button
          type="submit"
          form={`${id}-remove`}
          name="confirm"
          value="on"
          className="button button-ink button-block"
        >
          {t("Obriši nacrt")}
        </button>
      </Ask>

      <Sheet
        open={shown !== null}
        onClose={() => setPreview(null)}
        title={shown ? isolatedTitle(shown.title) : t("Pregled najave")}
        closeLabel={chrome[previewLocale].close}
      >
        {shown && (
          <>
            <div className={styles.previewBar}>
              <label htmlFor={`${id}-preview-locale`}>{t("Jezik")}</label>
              <select
                id={`${id}-preview-locale`}
                className={kit.input}
                value={previewLocale}
                onChange={(event) => setPreviewLocale(event.target.value as Locale)}
              >
                {locales.map((each) => (
                  <option key={each} value={each} lang={each}>
                    {localeNames[each]}
                  </option>
                ))}
              </select>
              <p className={kit.quiet} role="status">
                {untranslated
                  ? t("Na ovom jeziku nema prijevoda, pa osoba čita bosanski tekst.")
                  : t("Ovako najavu vidi osoba na izabranom jeziku.")}{" "}
                {t("Pregled ništa ne objavljuje.")}
              </p>
            </div>
            <div lang={previewLocale} dir={isRtl(previewLocale) ? "rtl" : "ltr"}>
              <AppNewsCard
                news={shown}
                words={chrome[previewLocale]}
                onClose={() => setPreview(null)}
                // In the preview the button only shows itself: the form stays open.
                onFollow={(event) => event.preventDefault()}
              />
            </div>
            {shown.button && (
              <p className={kit.quiet}>
                {t("Dugme vodi na:")} <bdi dir="ltr">{shown.button.target}</bdi>
              </p>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}

/** The question before an action that cannot be taken back, with the button that does it. */
function Ask({
  open,
  onClose,
  title,
  text,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text: string;
  /** The button that sends the form. */
  children: ReactNode;
}) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} title={title} closeLabel={t("Zatvori")}>
      <p className={styles.question}>{text}</p>
      <div className={styles.answers}>
        {children}
        <button type="button" className="button button-soft button-block" onClick={onClose}>
          {t("Odustani")}
        </button>
      </div>
    </Sheet>
  );
}
