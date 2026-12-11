import Link from "next/link";
import {
  type HomeFeaturedAdmin,
  type HomeFeaturedCandidate,
  type HomeFeaturedNotice,
  homeFeaturedLimit,
  homeFeaturedNotices,
  homeFeaturedPath,
  homeFeaturedQueryMax,
} from "../../lib/home-featured";
import { landingPreviewPath } from "../../lib/landing-editor";
import { getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import { AdminScreen, Avatar, Note, State } from "./AdminKit";
import styles from "./home-featured-admin.module.css";
import kit from "./kit.module.css";

type Action = (form: FormData) => Promise<void>;

async function Notice({ notice }: { notice: HomeFeaturedNotice | null }) {
  if (!notice) return null;
  const t = await getTranslator();
  const { text, bad } = homeFeaturedNotices[notice];
  return (
    <Note
      tone={bad ? "error" : "ok"}
      icon={bad ? "warning" : "check"}
      role={bad ? "alert" : "status"}
    >
      {t(text)}
    </Note>
  );
}
/** "Pregled naslovne" at the head of every Naslovna screen (prototype v5). */
export async function HomePreviewLink() {
  const t = await getTranslator();
  return (
    <Link className="button" href={landingPreviewPath} prefetch={false}>
      <Icon name="eye" />
      {t("Pregled naslovne")}
    </Link>
  );
}
const place = (category: string | null, city: string | null) =>
  [category, city].filter(Boolean).join(" · ");

/**
 * "Istaknute na početnoj": the administration alone chooses up to three businesses for the
 * home's featured block. No package or paid promotion puts one here, and being chosen grants
 * no mark and says nothing about verification. Built from the banner screen's own parts.
 */
export async function HomeFeaturedAdminScreen({
  data,
  query,
  found,
  notice,
  add,
  move,
  remove,
}: {
  data: { operatorId: string; featured: HomeFeaturedAdmin[] } | null;
  /** The search as typed, and what it found (null when nothing was searched). */
  query: string;
  found: HomeFeaturedCandidate[] | null;
  notice: HomeFeaturedNotice | null;
  add: Action;
  move: Action;
  remove: Action;
}) {
  const t = await getTranslator();
  const full = (data?.featured.length ?? 0) >= homeFeaturedLimit;
  return (
    <AdminScreen
      title={t("Istaknute na početnoj")}
      backHref="/administracija"
      backLabel={t("Nazad")}
      design="home-featured-admin"
      actions={<HomePreviewLink />}
    >
      {!data ? (
        <Note tone="error" icon="warning" role="alert">
          {t("Administracija trenutno nije dostupna.")}
        </Note>
      ) : (
        <>
          <Note>
            {t(
              "Istaknute djelatnosti bira samo administracija, najviše tri. Ne naplaćuje se, ne dolazi s članarinom i nije oznaka provjere.",
            )}
          </Note>
          <Notice notice={notice} />
          <div className={styles.columns}>
            <section aria-labelledby="istaknute-na-pocetnoj">
              <div className={kit.sectionHead}>
                <div>
                  <h2 id="istaknute-na-pocetnoj">{t("Na početnoj")}</h2>
                  <p>
                    {t("{n} od {ukupno}, redom kojim ih posjetilac vidi", {
                      n: data.featured.length,
                      ukupno: homeFeaturedLimit,
                    })}
                  </p>
                </div>
              </div>
              {data.featured.length === 0 ? (
                <div className={styles.box}>
                  <p className={kit.quiet}>{t("Nijedna djelatnost nije istaknuta.")}</p>
                </div>
              ) : (
                <ol className={styles.box}>
                  {data.featured.map((item, index) => (
                    <li key={item.businessId} className={styles.row}>
                      <i className={styles.place} aria-hidden="true">
                        {index + 1}
                      </i>
                      <Avatar name={item.title} size={48} />
                      <span className={styles.text}>
                        <strong dir="auto">{item.title}</strong>
                        <span dir="auto">
                          {place(item.category, item.city) || t("Bez kategorije")}
                        </span>
                        {!item.public && <State tone="error">{t("Nije javna")}</State>}
                      </span>
                      <span className={styles.actions}>
                        <form action={move}>
                          <input type="hidden" name="operator" value={data.operatorId} />
                          <input type="hidden" name="business" value={item.businessId} />
                          <input type="hidden" name="direction" value="up" />
                          <button
                            className={`${styles.round} ${styles.up}`}
                            type="submit"
                            disabled={index === 0}
                            aria-label={t("Pomjeri gore: {title}", { title: item.title })}
                          >
                            <Icon name="chevron" />
                          </button>
                        </form>
                        <form action={move}>
                          <input type="hidden" name="operator" value={data.operatorId} />
                          <input type="hidden" name="business" value={item.businessId} />
                          <input type="hidden" name="direction" value="down" />
                          <button
                            className={`${styles.round} ${styles.down}`}
                            type="submit"
                            disabled={index === data.featured.length - 1}
                            aria-label={t("Pomjeri dolje: {title}", { title: item.title })}
                          >
                            <Icon name="chevron" />
                          </button>
                        </form>
                        <form action={remove}>
                          <input type="hidden" name="operator" value={data.operatorId} />
                          <input type="hidden" name="business" value={item.businessId} />
                          <button
                            className="button button-small"
                            type="submit"
                            aria-label={t("Ukloni s početne: {title}", { title: item.title })}
                          >
                            {t("Ukloni")}
                          </button>
                        </form>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section aria-labelledby="istaknute-dodaj">
              <div className={kit.sectionHead}>
                <div>
                  <h2 id="istaknute-dodaj">{t("Dodaj djelatnost")}</h2>
                  <p>{t("Samo objavljene djelatnosti")}</p>
                </div>
              </div>
              {full ? (
                <Note>{t("Na početnoj mogu stajati najviše tri djelatnosti.")}</Note>
              ) : (
                <>
                  <form action={homeFeaturedPath} method="get" className={styles.search}>
                    <label className={kit.search}>
                      <span className={kit.sr}>{t("Naziv ili mjesto")}</span>
                      <Icon name="search" aria-hidden="true" />
                      <input
                        className={kit.input}
                        id="featured-search"
                        name="trazi"
                        type="search"
                        dir="auto"
                        minLength={2}
                        maxLength={homeFeaturedQueryMax}
                        defaultValue={query}
                        placeholder={t("Naziv ili mjesto")}
                      />
                    </label>
                    <button className="button" type="submit">
                      {t("Traži")}
                    </button>
                  </form>
                  {found && (
                    <section aria-label={t("Rezultati pretrage")}>
                      {found.length ? (
                        <ul className={styles.found}>
                          {found.map((item) => (
                            <li key={item.businessId} className={styles.row}>
                              <Avatar name={item.title} size={48} />
                              <span className={styles.text}>
                                <strong dir="auto">{item.title}</strong>
                                <span dir="auto">
                                  {place(item.category, item.city) || t("Bez kategorije")}
                                </span>
                              </span>
                              <form action={add}>
                                <input type="hidden" name="operator" value={data.operatorId} />
                                <input type="hidden" name="business" value={item.businessId} />
                                <button
                                  className={`button button-small ${styles.soft}`}
                                  type="submit"
                                  aria-label={t("Istakni: {title}", { title: item.title })}
                                >
                                  {t("Istakni")}
                                </button>
                              </form>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className={kit.quiet}>
                          {t("Nema objavljenih djelatnosti za tu pretragu.")}
                        </p>
                      )}
                    </section>
                  )}
                  <details className={styles.byLink}>
                    <summary>{t("Dodaj po linku ili ID-u")}</summary>
                    <form action={add} className={styles.linkForm}>
                      <input type="hidden" name="operator" value={data.operatorId} />
                      <label className={kit.field} htmlFor="featured-business">
                        <span className={kit.fieldLabel}>{t("Djelatnost")}</span>
                        <input
                          className={kit.input}
                          id="featured-business"
                          name="business"
                          dir="ltr"
                          required
                          aria-describedby="featured-business-hint"
                        />
                        <small id="featured-business-hint">
                          {t(
                            "Zalijepi link profila djelatnosti ili njen ID. Mora biti objavljena.",
                          )}
                        </small>
                      </label>
                      <button className="button button-ink" type="submit">
                        {t("Dodaj")}
                      </button>
                    </form>
                  </details>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </AdminScreen>
  );
}
