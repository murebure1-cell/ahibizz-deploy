import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import admin from "../../../../components/admin/admin-screens.module.css";
import table from "../../../../components/admin/admin-table.module.css";
import { ArticleEditor } from "../../../../components/content-hub/ArticleEditor";
import styles from "../../../../components/content-hub/content-hub.module.css";
import { ScreenBar } from "../../../../components/ui/Rows";
import { adminSectionPath, contentPaths } from "../../../../lib/admin-navigation";
import { articleCategories, articleSlug } from "../../../../lib/content-hub";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getContentHub } from "../../../../server/content-hub";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Članci" };
const route = contentPaths.articles;

export default async function ContentArticles({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const query = await searchParams;
  const slug = articleSlug(query.uredi) ? query.uredi : null;
  // As drawn: the table first; the editor opens under it for one article or a new one.
  const writing = slug !== null || query.novi === "1";
  const page =
    typeof query.strana === "string" && /^[1-9]\d{0,3}$/.test(query.strana)
      ? Number(query.strana)
      : 1;
  const service = getContentHub();
  let data: Awaited<ReturnType<NonNullable<typeof service>["adminPage"]>> | undefined;
  try {
    data = await service?.adminPage(await headers(), slug, page);
  } catch (error) {
    if (error instanceof AccountAccessError) {
      if (error.status === 401) redirect(`/prijava?nastavi=${encodeURIComponent(route)}`);
      if (error.status === 403) redirect("/nalog");
    }
  }
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={admin.wide}>
      <ScreenBar title="Članci" backHref={adminSectionPath("content")} backLabel={t("Sadržaj")} />
      <div className={`${styles.page} ${admin.flush}`}>
        {query.sacuvano === "1" && data?.editing && <p role="status">Članak je sačuvan.</p>}
        {data ? (
          <>
            <div className={table.tableHead}>
              <p className={styles.caption}>
                Blog za članove i goste. Tekst se piše na bosanskom; prijevod se pravi pri objavi.
              </p>
              <Link href={`${route}?novi=1#uredi`} className={styles.accent}>
                Novi članak
              </Link>
            </div>
            <ul className={table.box}>
              <li className={`${table.tr} ${table.th}`} aria-hidden="true">
                <span className={table.c}>Naslov</span>
                <span className={table.fix} style={{ "--w": "160px" } as CSSProperties}>
                  Kategorija
                </span>
                <span className={table.fix} style={{ "--w": "110px" } as CSSProperties}>
                  Stanje
                </span>
                <span className={table.fix} style={{ "--w": "80px" } as CSSProperties} />
              </li>
              {!data.articles.length && <li className={table.empty}>Još nema članaka.</li>}
              {data.articles.map((article) => (
                <li
                  key={article.slug}
                  className={table.tr}
                  aria-current={slug === article.slug ? "true" : undefined}
                >
                  <span className={table.c}>
                    <b>{article.title}</b>
                  </span>
                  <span className={table.fix} style={{ "--w": "160px" } as CSSProperties}>
                    {articleCategories[article.category]}
                  </span>
                  <span className={table.fix} style={{ "--w": "110px" } as CSSProperties}>
                    <span
                      className={table.chip}
                      data-tone={article.publishedAt ? undefined : "quiet"}
                    >
                      {article.featured ? "Izdvojeno" : article.publishedAt ? "Objavljen" : "Nacrt"}
                    </span>
                  </span>
                  <span
                    className={`${table.end} ${table.fix}`}
                    style={{ "--w": "80px" } as CSSProperties}
                  >
                    <Link
                      className={styles.secondary}
                      href={`${route}?uredi=${article.slug}&strana=${page}#uredi`}
                      aria-label={`Uredi: ${article.title}`}
                    >
                      Uredi
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
            {(page > 1 || data.more) && (
              <nav className={styles.pageFooter} aria-label="Stranice članaka">
                {page > 1 && (
                  <Link href={`${route}?strana=${page - 1}`} className={styles.secondary}>
                    Prethodna
                  </Link>
                )}
                {data.more && (
                  <Link href={`${route}?strana=${page + 1}`} className={styles.secondary}>
                    Sljedeća
                  </Link>
                )}
              </nav>
            )}
            {writing &&
              (slug && !data.editing ? (
                <p role="status">Odabrani članak nije pronađen.</p>
              ) : (
                <ArticleEditor
                  key={data.editing ? `${data.editing.slug}-${data.editing.revision}` : "new"}
                  actor={data.actor}
                  article={data.editing}
                />
              ))}
          </>
        ) : (
          <p role="status">Članci trenutno nisu dostupni.</p>
        )}
      </div>
    </main>
  );
}
