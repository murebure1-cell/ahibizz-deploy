import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminScreen, AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { ArticleEditor } from "../../../../components/content-hub/ArticleEditor";
import { panel } from "../../../../components/ui/Panel";
import { contentBack, contentPaths } from "../../../../lib/admin-navigation";
import { articleCategories, articleSlug } from "../../../../lib/content-hub";
import { accountDate } from "../../../../lib/display-date";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getContentHub } from "../../../../server/content-hub";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Blog" };
const route = contentPaths.articles;

export default async function ContentArticles({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const query = await searchParams;
  const slug = articleSlug(query.uredi) ? query.uredi : null;
  const page =
    typeof query.strana === "string" && /^[1-9]\d{0,3}$/.test(query.strana)
      ? Number(query.strana)
      : 1;
  const list = page > 1 ? `${route}?strana=${page}` : route;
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
  if (!data) return <AdminUnavailable title="Blog" back={contentBack} />;
  if (slug || query.novi === "1") {
    const missing = slug !== null && !data.editing;
    return (
      <AdminScreen
        title={slug ? "Uredi članak" : "Novi članak"}
        back={{ href: list, label: "Blog" }}
      >
        {missing ? (
          <p className={panel.error} role="alert">
            Ovaj članak nije pronađen.
          </p>
        ) : (
          <>
            {query.sacuvano === "1" && data.editing && (
              <p className={panel.done} role="status">
                Članak je sačuvan.
              </p>
            )}
            <ArticleEditor
              key={data.editing ? `${data.editing.slug}-${data.editing.revision}` : "new"}
              actor={data.actor}
              article={data.editing}
            />
          </>
        )}
      </AdminScreen>
    );
  }
  return (
    <AdminScreen
      title="Blog"
      back={contentBack}
      lead="Članci za članove i goste. Pišu se na bosanskom i ne prevode se."
      tools={
        <Link href={`${route}?novi=1`} className={panel.main}>
          Novi članak
        </Link>
      }
    >
      <div className={panel.scroll}>
        {data.articles.length > 0 ? (
          <table className={panel.table}>
            <thead>
              <tr>
                <th scope="col">Članak</th>
                <th scope="col" data-wide="">
                  Datum objave
                </th>
                <th scope="col">Stanje</th>
              </tr>
            </thead>
            <tbody>
              {data.articles.map((article) => (
                <tr key={article.slug}>
                  <td>
                    <Link
                      href={`${route}?uredi=${article.slug}${page > 1 ? `&strana=${page}` : ""}`}
                      prefetch={false}
                      className={panel.who}
                    >
                      <span className={panel.two}>
                        <span>{article.title}</span>
                        <span>{articleCategories[article.category]}</span>
                      </span>
                    </Link>
                  </td>
                  <td data-wide="">
                    {article.publishedAt ? accountDate(article.publishedAt) : "—"}
                  </td>
                  <td>
                    <span
                      className={panel.tone}
                      data-tone={article.publishedAt ? "accent" : undefined}
                    >
                      {article.featured ? "Izdvojen" : article.publishedAt ? "Objavljen" : "Nacrt"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className={panel.empty}>Još nema članaka.</p>
        )}
      </div>
      {(page > 1 || data.more) && (
        <nav className={panel.pager} aria-label="Stranice članaka">
          <span>Strana {page}</span>
          <span>
            {page > 1 && (
              <Link
                href={page === 2 ? route : `${route}?strana=${page - 1}`}
                className={panel.quiet}
              >
                Prethodna
              </Link>
            )}
            {data.more && (
              <Link href={`${route}?strana=${page + 1}`} className={panel.quiet}>
                Sljedeća
              </Link>
            )}
          </span>
        </nav>
      )}
    </AdminScreen>
  );
}
