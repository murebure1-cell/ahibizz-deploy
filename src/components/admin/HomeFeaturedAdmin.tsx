import { adminSectionPath } from "../../lib/admin-navigation";
import {
  type HomeFeaturedAdmin,
  type HomeFeaturedCandidate,
  type HomeFeaturedNotice,
  homeFeaturedLimit,
  homeFeaturedNotices,
  homeFeaturedPath,
  homeFeaturedQueryMax,
} from "../../lib/home-featured";
import { getTranslator } from "../../server/i18n";
import { RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import table from "./admin-table.module.css";
import banner from "./home-banner-admin.module.css";
import styles from "./home-featured-admin.module.css";

type Action = (form: FormData) => Promise<void>;

async function Notice({ notice }: { notice: HomeFeaturedNotice | null }) {
  if (!notice) return null;
  const t = await getTranslator();
  const { text, bad } = homeFeaturedNotices[notice];
  return (
    <p className={banner.notice} data-bad={bad ? "" : undefined} role={bad ? "alert" : "status"}>
      {t(text)}
    </p>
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
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="home-featured-admin">
      <ScreenBar
        title={t("Istaknute na početnoj")}
        backHref={adminSectionPath("businesses")}
        backLabel={t("Djelatnosti")}
      />
      {!data ? (
        <p className={banner.notice} data-bad="" role="alert">
          {t(
            "Administracija trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.",
          )}
        </p>
      ) : (
        <>
          <p className={rowStyles.lead}>
            {t(
              "Istaknute djelatnosti bira samo administracija, najviše tri. Ne naplaćuje se, ne dolazi s članarinom i nije oznaka provjere.",
            )}
          </p>
          <Notice notice={notice} />
          {/* As drawn on "Računar": the chosen businesses in one table, the order by arrows. */}
          <ul className={`${table.box} ${table.inset}`} aria-label={t("Na početnoj")}>
            <li className={`${table.tr} ${table.th}`} aria-hidden="true">
              <span className={table.num}>#</span>
              <span className={table.c}>{t("Djelatnost")}</span>
              <span className={`${table.c} ${table.wide}`}>{t("Grad")}</span>
              <span className={table.end} />
            </li>
            {data.featured.length === 0 && (
              <li className={table.empty}>{t("Nijedna djelatnost nije istaknuta.")}</li>
            )}
            {data.featured.map((item, index) => (
              <li key={item.businessId} className={table.tr}>
                <span className={table.num}>{index + 1}</span>
                <span className={table.c}>
                  <b dir="auto">{item.title}</b>
                  <small dir="auto">{item.category || t("Bez kategorije")}</small>
                </span>
                <span className={`${table.c} ${table.wide}`} dir="auto">
                  {item.city}
                </span>
                <span className={`${styles.actions} ${table.end}`}>
                  {!item.public && <RowPill kind="off">{t("Nije javna")}</RowPill>}
                  <form action={move}>
                    <input type="hidden" name="operator" value={data.operatorId} />
                    <input type="hidden" name="business" value={item.businessId} />
                    <input type="hidden" name="direction" value="up" />
                    <button
                      className={`button ${styles.small}`}
                      type="submit"
                      disabled={index === 0}
                      aria-label={t("Pomjeri gore: {title}", { title: item.title })}
                    >
                      ↑
                    </button>
                  </form>
                  <form action={move}>
                    <input type="hidden" name="operator" value={data.operatorId} />
                    <input type="hidden" name="business" value={item.businessId} />
                    <input type="hidden" name="direction" value="down" />
                    <button
                      className={`button ${styles.small}`}
                      type="submit"
                      disabled={index === data.featured.length - 1}
                      aria-label={t("Pomjeri dolje: {title}", { title: item.title })}
                    >
                      ↓
                    </button>
                  </form>
                  <form action={remove}>
                    <input type="hidden" name="operator" value={data.operatorId} />
                    <input type="hidden" name="business" value={item.businessId} />
                    <button
                      className={`button ${styles.small} ${styles.danger}`}
                      type="submit"
                      aria-label={t("Ukloni s početne: {title}", { title: item.title })}
                    >
                      {t("Ukloni")}
                    </button>
                  </form>
                </span>
              </li>
            ))}
          </ul>

          {full ? (
            <p className={rowStyles.lead}>
              {t("Na početnoj mogu stajati najviše tri djelatnosti.")}
            </p>
          ) : (
            <>
              <form action={homeFeaturedPath} method="get" className={table.searchRow}>
                <input
                  id="featured-search"
                  name="trazi"
                  type="search"
                  dir="auto"
                  minLength={2}
                  maxLength={homeFeaturedQueryMax}
                  defaultValue={query}
                  placeholder={t("Traži djelatnost po nazivu…")}
                  aria-label={t("Pronađi objavljenu djelatnost")}
                />
                <button className="button" type="submit">
                  {t("Traži")}
                </button>
              </form>
              {found && (
                <section className={banner.form} aria-label={t("Rezultati pretrage")}>
                  {found.length ? (
                    <ul className={styles.found}>
                      {found.map((item) => (
                        <li key={item.businessId}>
                          <span className={styles.foundText}>
                            <strong dir="auto">{item.title}</strong>
                            <span dir="auto">
                              {place(item.category, item.city) || t("Bez kategorije")}
                            </span>
                          </span>
                          <form action={add}>
                            <input type="hidden" name="operator" value={data.operatorId} />
                            <input type="hidden" name="business" value={item.businessId} />
                            <button
                              className={`button ${styles.small}`}
                              type="submit"
                              aria-label={t("Dodaj: {title}", { title: item.title })}
                            >
                              {t("Dodaj")}
                            </button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.empty}>
                      {t("Nema objavljenih djelatnosti za tu pretragu.")}
                    </p>
                  )}
                </section>
              )}
              <form action={add} className={banner.form}>
                <h2>{t("Dodaj djelatnost")}</h2>
                <input type="hidden" name="operator" value={data.operatorId} />
                <label htmlFor="featured-business">{t("Djelatnost")}</label>
                <input
                  id="featured-business"
                  name="business"
                  dir="ltr"
                  required
                  aria-describedby="featured-business-hint"
                />
                <small id="featured-business-hint">
                  {t("Zalijepi link profila djelatnosti ili njen ID. Mora biti objavljena.")}
                </small>
                <button className="button button-primary" type="submit">
                  {t("Dodaj")}
                </button>
              </form>
            </>
          )}
        </>
      )}
    </main>
  );
}
