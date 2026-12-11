import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminScreen, ErrorBox } from "../../../../components/admin/AdminKit";
import { ArticleBoard } from "../../../../components/admin/ArticleBoard";
import { contentPaths } from "../../../../lib/admin-navigation";
import { articleSlug } from "../../../../lib/content-hub";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getContentHub } from "../../../../server/content-hub";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Uređivanje bloga" };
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
  const open = query.novi === "1" ? "new" : slug;
  return (
    <AdminScreen title={t("Članci")}>
      {data ? (
        <ArticleBoard
          articles={data.articles.map((article) => ({
            slug: article.slug,
            title: article.title,
            category: article.category,
            featured: article.featured,
            publishedAt: article.publishedAt,
          }))}
          page={page}
          more={data.more}
          actor={data.actor}
          editing={data.editing ?? undefined}
          open={open}
          missing={Boolean(slug && !data.editing)}
          saved={query.sacuvano === "1"}
        />
      ) : (
        <ErrorBox text={t("Uređivanje bloga trenutno nije dostupno.")} />
      )}
    </AdminScreen>
  );
}
