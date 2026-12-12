import Link from "next/link";
import {
  type AppNewsAdmin,
  type AppNewsChrome,
  type AppNewsField,
  type AppNewsNotice,
  appNewsChrome,
  appNewsFieldLabels,
  appNewsLocales,
  appNewsNotices,
  appNewsPath,
  appNewsState,
  appNewsStates,
  sarajevoDay,
} from "../../lib/app-news";
import { localDate } from "../../lib/display-date";
import { type Locale, localeNames, locales } from "../../lib/i18n/locales";
import { translator } from "../../lib/i18n/translate-catalog";
import { getLocale, getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import { AdminScreen, AdminTable, Empty, ErrorBox, Note, State } from "./AdminKit";
import { AppNewsForm } from "./AppNewsForm";
import styles from "./app-news-admin.module.css";
import kit from "./kit.module.css";

type Action = (form: FormData) => Promise<void>;

async function Notice({
  notice,
  fields,
}: {
  notice: AppNewsNotice | null;
  fields: AppNewsField[];
}) {
  if (!notice) return null;
  const t = await getTranslator();
  const { text, bad } = appNewsNotices[notice];
  return (
    <Note
      tone={bad ? "error" : "ok"}
      icon={bad ? "warning" : "check"}
      role={bad ? "alert" : "status"}
    >
      {t(text)}
      {fields.length > 0 && ` ${fields.map((name) => t(appNewsFieldLabels[name])).join(", ")}.`}
    </Note>
  );
}

const editPath = (id: string) => `${appNewsPath}?uredi=${id}`;
const newPath = `${appNewsPath}?nova=1`;

/**
 * "Novosti u aplikaciji" (the owner's "ok radi" of 2026-12-12): the administration writes a short
 * announcement, sees it as the person will, publishes it and takes it back. The list is the
 * administration's table; one announcement is a form on its own screen, as "Nova opomena". No
 * membership and no payment puts an announcement here, and it sends no e-mail and no push.
 */
export async function AppNewsAdminScreen({
  data,
  editing,
  fresh,
  notice,
  fields,
  save,
  withdraw,
  remove,
}: {
  data: { operatorId: string; news: AppNewsAdmin[] } | null;
  /** The announcement open for changes; null for the list or a new one. */
  editing: AppNewsAdmin | null;
  /** A new announcement is being written. */
  fresh: boolean;
  notice: AppNewsNotice | null;
  fields: AppNewsField[];
  save: Action;
  withdraw: Action;
  remove: Action;
}) {
  const t = await getTranslator();
  const locale = await getLocale();
  const today = sarajevoDay();
  /** A day inside a sentence: the Bosnian date's own full stop is not doubled. */
  const day = (value: string) => localDate(value, locale).replace(/\.$/, "");
  if (!data)
    return (
      <AdminScreen title={t("Novosti u aplikaciji")} design="app-news-admin">
        <ErrorBox text={t("Administracija trenutno nije dostupna.")} />
      </AdminScreen>
    );

  if (editing || fresh) {
    const state = editing ? appNewsState(editing, today) : null;
    // The sheet's own words in every language, so the preview is what each reader gets.
    const chrome = Object.fromEntries(
      locales.map((each) => {
        const say = translator(each);
        return [
          each,
          {
            kicker: say(appNewsChrome.kicker),
            done: say(appNewsChrome.done),
            close: say(appNewsChrome.close),
          },
        ];
      }),
    ) as Record<Locale, AppNewsChrome>;
    return (
      <AdminScreen
        title={editing ? <bdi>{editing.title}</bdi> : t("Nova najava")}
        description={
          state ? (
            <State tone={appNewsStates[state].tone}>{t(appNewsStates[state].label)}</State>
          ) : undefined
        }
        backHref={appNewsPath}
        backLabel={t("Nazad")}
        design="app-news-admin"
        detail
      >
        <div className={styles.detail}>
          <Notice notice={notice} fields={fields} />
          <Note>
            {state === "published" && editing?.publishedAt
              ? t(
                  "Objavljeno {datum}. Izmjena se ne prikazuje ponovo osobama koje su najavu već zatvorile.",
                  { datum: day(editing.publishedAt) },
                )
              : state === "expired"
                ? t("Datum „Prikazuj do” je prošao, pa se najava više ne prikazuje.")
                : state === "withdrawn" && editing?.withdrawnAt
                  ? t("Povučeno {datum}. Povučena najava se više ne mijenja i ne objavljuje.", {
                      datum: day(editing.withdrawnAt),
                    })
                  : t(
                      "Nacrt vidi samo administracija. Objavljenu najavu svaka prijavljena osoba vidi jednom, kad otvori aplikaciju.",
                    )}
          </Note>
          <AppNewsForm
            news={editing}
            state={state}
            operatorId={data.operatorId}
            invalid={fields}
            chrome={chrome}
            today={today}
            save={save}
            withdraw={withdraw}
            remove={remove}
          />
        </div>
      </AdminScreen>
    );
  }

  const add = (
    <Link className="button button-ink" href={newPath} prefetch={false}>
      <Icon name="plus" aria-hidden="true" />
      {t("Nova najava")}
    </Link>
  );
  return (
    <AdminScreen title={t("Novosti u aplikaciji")} design="app-news-admin" actions={add}>
      <div className={kit.toolbar}>
        <p className={kit.quiet}>
          {t(
            "Kratka najava koju prijavljena osoba vidi jednom, kad otvori aplikaciju. Ne šalje se emailom ni kao obavijest.",
          )}
        </p>
      </div>
      {notice && (
        <div className={styles.gap}>
          <Notice notice={notice} fields={fields} />
        </div>
      )}
      {data.news.length === 0 ? (
        <Empty
          icon="megaphone"
          title={t("Još nema najava.")}
          text={t("Napiši prvu najavu. Dok je ne objaviš, niko je ne vidi.")}
          action={add}
        />
      ) : (
        <AdminTable
          label={t("Najave")}
          columns={[
            { label: t("Najava") },
            { label: t("Stanje") },
            { label: t("Objavljeno") },
            { label: t("Prikazuj do") },
            { label: t("Prijevodi") },
          ]}
          rows={data.news.map((news) => {
            const state = appNewsStates[appNewsState(news, today)];
            const translated = appNewsLocales.filter((each) => news.translations[each]);
            return {
              key: news.id,
              name: news.title,
              href: editPath(news.id),
              first: (
                <div className={`${kit.whoText} ${styles.name}`}>
                  <b>
                    <Link href={editPath(news.id)} prefetch={false}>
                      <bdi>{news.title}</bdi>
                    </Link>
                  </b>
                  <span dir="auto">{news.body}</span>
                </div>
              ),
              cells: [
                [
                  <State key="s" tone={state.tone}>
                    {t(state.label)}
                  </State>,
                  t("Stanje"),
                ],
                [
                  <span key="o" className={kit.quiet}>
                    {news.publishedAt ? localDate(news.publishedAt, locale) : "—"}
                  </span>,
                  t("Objavljeno"),
                ],
                [
                  <span key="d" className={kit.quiet}>
                    {news.showsUntil ? localDate(news.showsUntil, locale) : t("bez kraja")}
                  </span>,
                  t("Prikazuj do"),
                ],
                [
                  <span key="p" className={kit.quiet}>
                    {translated.length
                      ? translated.map((each) => localeNames[each]).join(", ")
                      : "—"}
                  </span>,
                  t("Prijevodi"),
                ],
              ],
            };
          })}
        />
      )}
    </AdminScreen>
  );
}
