import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminScreen, ErrorBox, State } from "../../../components/admin/AdminKit";
import look from "../../../components/admin/articles.module.css";
import kit from "../../../components/admin/kit.module.css";
import { Icon } from "../../../components/Icon";
import { contentPaths } from "../../../lib/admin-navigation";
import { type ArticleSummary, articleCategories } from "../../../lib/content-hub";
import { localDate } from "../../../lib/display-date";
import { msg } from "../../../lib/i18n/translate";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../server/auth/accounts";
import { getContentHub } from "../../../server/content-hub";
import { getLocale, getTranslator } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sadržaj", robots: { index: false, follow: false } };

const places = [
  {
    href: contentPaths.articles,
    icon: "doc",
    title: msg("Članci"),
    text: msg("Piši, uređuj i objavljuj članke bloga."),
  },
  {
    href: contentPaths.design,
    icon: "sliders",
    title: msg("Izgled početne"),
    text: msg("Naslov, fotografija, redoslijed sekcija i boje koje vidi posjetilac."),
  },
  {
    href: contentPaths.categories,
    icon: "grid",
    title: msg("Kategorije"),
    text: msg("Kategorije i potkategorije u koje se razvrstavaju djelatnosti."),
  },
] as const;

/**
 * The owner's entry to everything a visitor reads (prototype v5 "sadrzaj/pocetak"): the three
 * places as cards and the articles changed last. Each page behind it checks the owner again.
 */
export default async function ContentHome() {
  await requireOpen();
  const loginPath = `/prijava?nastavi=${encodeURIComponent(contentPaths.home)}`;
  const requestHeaders = await headers();
  let profile: SafeAccountProfile | undefined;
  try {
    const service = getAccountService();
    if (service) profile = await service.read(requestHeaders);
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(loginPath);
  }
  if (profile && profile.role !== "owner") redirect("/nalog");
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  let latest: ArticleSummary[] | null = null;
  if (profile) {
    try {
      latest = (await getContentHub()?.adminPage(requestHeaders, null, 1))?.articles ?? null;
    } catch {
      // The cards still lead on; the list says it is not available.
    }
  }
  return (
    <AdminScreen title={t("Sadržaj")}>
      {!profile ? (
        <ErrorBox text={t("Sadržaj trenutno nije dostupan. Pokušaj ponovo kasnije.")} />
      ) : (
        <>
          <ul className={look.places}>
            {places.map((place) => (
              <li key={place.href}>
                <Link className={look.place} href={place.href} prefetch={false}>
                  <Icon name={place.icon} />
                  <strong>{t(place.title)}</strong>
                  <span>{t(place.text)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <section className={kit.section} aria-labelledby="zadnji-clanci">
            <div className={kit.sectionHead}>
              <h2 id="zadnji-clanci">{t("Zadnji članci")}</h2>
              <Link className={kit.textLink} href={contentPaths.articles} prefetch={false}>
                {t("Svi članci")}
              </Link>
            </div>
            {latest === null ? (
              <p className={kit.quiet} role="status">
                {t("Uređivanje bloga trenutno nije dostupno.")}
              </p>
            ) : latest.length ? (
              <ul className={look.latest}>
                {latest.slice(0, 3).map((article) => (
                  <li key={article.slug}>
                    <Link href={`${contentPaths.articles}?uredi=${article.slug}`} prefetch={false}>
                      <span
                        className={look.latestIcon}
                        data-category={article.category}
                        aria-hidden="true"
                      >
                        <Icon name="book" />
                      </span>
                      <span className={look.latestText}>
                        <b>{article.title}</b>
                        <span>
                          {[
                            t(articleCategories[article.category]),
                            article.publishedAt ? localDate(article.publishedAt, locale) : null,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </span>
                      <State tone={article.publishedAt ? "ok" : undefined}>
                        {article.publishedAt ? t("Objavljen") : t("Nacrt")}
                      </State>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={kit.quiet}>{t("Još nema članaka.")}</p>
            )}
          </section>
        </>
      )}
    </AdminScreen>
  );
}
