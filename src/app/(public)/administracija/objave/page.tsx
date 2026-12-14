import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminScreen, AdminTable, Empty, Note, State } from "../../../../components/admin/AdminKit";
import kit from "../../../../components/admin/kit.module.css";
import styles from "../../../../components/admin/social-posts-admin.module.css";
import { Icon } from "../../../../components/Icon";
import { CopyPostText } from "../../../../components/marketing/CopyPostText";
import { bosnianDateTime } from "../../../../lib/display-date";
import { msg } from "../../../../lib/i18n/translate";
import { socialPostsAdminPath } from "../../../../lib/social-posts";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { boundToOperator } from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";
import { getSocialPosts } from "../../../../server/social-posts";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Objave za mreže");

const notices: Record<string, { text: string; bad: boolean }> = {
  objavljeno: { text: msg("Označeno kao objavljeno. Vlasnik to vidi u Marketingu."), bad: false },
  link: { text: msg("Link mora počinjati s https://."), bad: true },
  provjeri: { text: msg("Odluka nije sačuvana. Pokušaj ponovo."), bad: true },
};

async function publish(form: FormData) {
  "use server";
  let notice = "objavljeno";
  try {
    const posts = getSocialPosts();
    if (!posts) throw new AccountAccessError(503, "UNAVAILABLE");
    await posts.publish(
      boundToOperator(await headers(), form.get("operator")),
      form.get("id"),
      form.get("link"),
    );
  } catch (error) {
    notice =
      error instanceof AccountAccessError && error.code === "INVALID_LINK" ? "link" : "provjeri";
  }
  redirect(`${socialPostsAdminPath}?poruka=${notice}`);
}

/**
 * "Objave za mreže" (canvas "AhiBizz marketing", 2026-12-07): posts the owners approved, for the
 * administration to put on AhiBizz's Facebook and Instagram by hand and mark published. Posting
 * through the Meta and TikTok connections comes later, once those accounts exist.
 */
export default async function SocialPostsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ poruka?: string; prikaz?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const { poruka, prikaz } = await searchParams;
  const view = prikaz === "objavljeno" ? "published" : "ready";
  const shown = typeof poruka === "string" ? notices[poruka] : undefined;
  let data: Awaited<ReturnType<NonNullable<ReturnType<typeof getSocialPosts>>["queue"]>> | null =
    null;
  try {
    data = (await getSocialPosts()?.queue(await headers())) ?? null;
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(socialPostsAdminPath)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
  }
  return (
    <AdminScreen title={t("Objave za mreže")} backHref="/administracija" backLabel={t("Nazad")}>
      {!data ? (
        <Note tone="error" icon="warning" role="alert">
          {t("Administracija trenutno nije dostupna.")}
        </Note>
      ) : (
        <>
          <div className={kit.toolbar}>
            <nav className={kit.pills} aria-label={t("Objave za mreže")}>
              <Link
                className={kit.pill}
                href={socialPostsAdminPath}
                aria-current={view === "ready" ? "page" : undefined}
                prefetch={false}
              >
                {t("Čeka objavu")} <b>{data.ready.length}</b>
              </Link>
              <Link
                className={kit.pill}
                href={`${socialPostsAdminPath}?prikaz=objavljeno`}
                aria-current={view === "published" ? "page" : undefined}
                prefetch={false}
              >
                {t("Objavljeno")} <b>{data.published.length}</b>
              </Link>
            </nav>
            <p className={kit.quiet}>
              {t("Objavu na mreže objavljuješ ti, ručno. Ovdje je tekst i slika.")}
            </p>
          </div>
          <Note>
            {t(
              "Objave koje su vlasnici odobrili. Kopiraj tekst, preuzmi sliku, objavi na AhiBizz Facebooku i Instagramu, pa označi kao objavljeno. Čeka vlasnike: {count}.",
              { count: data.waiting },
            )}
          </Note>
          {shown && (
            <div className={styles.gap}>
              <Note
                tone={shown.bad ? "error" : "ok"}
                icon={shown.bad ? "warning" : "check"}
                role={shown.bad ? "alert" : "status"}
              >
                {t(shown.text)}
              </Note>
            </div>
          )}
          {view === "ready" ? (
            data.ready.length === 0 ? (
              <div className={styles.gap}>
                <Empty icon="share" title={t("Nijedna objava ne čeka objavljivanje.")} />
              </div>
            ) : (
              <div className={styles.list}>
                {data.ready.map((post) => (
                  <article key={post.id} className={styles.post} aria-label={post.business}>
                    {post.image ? (
                      // biome-ignore lint/performance/noImgElement: the business's own picture, already sized and cached.
                      <img src={post.image} alt="" className={styles.picture} loading="lazy" />
                    ) : (
                      <div className={styles.noPicture}>
                        {t("Djelatnost još nema fotografiju.")}
                      </div>
                    )}
                    <form action={publish} className={styles.body}>
                      <input type="hidden" name="operator" value={data.operatorId} />
                      <input type="hidden" name="id" value={post.id} />
                      <div className={styles.head}>
                        <div className={kit.whoText}>
                          <b dir="auto">{post.business}</b>
                          <span dir="auto">{post.owner}</span>
                        </div>
                        <State tone="wait">{t("Čeka objavu")}</State>
                      </div>
                      <p className={styles.text} dir="auto">
                        {post.body}
                      </p>
                      <div className={styles.actions}>
                        <CopyPostText text={post.body} className="button button-small" />
                        {post.image && (
                          <a
                            className="button button-small"
                            href={`/api/objave/${post.id}/slika`}
                            download
                            target="_blank"
                            rel="noopener"
                          >
                            <Icon name="download" />
                            {t("Preuzmi sliku")}
                          </a>
                        )}
                      </div>
                      <div className={styles.publish}>
                        <label className={kit.field}>
                          <span className={kit.fieldLabel}>{t("Link objave (nije obavezan)")}</span>
                          <input
                            className={kit.input}
                            name="link"
                            type="url"
                            inputMode="url"
                            placeholder="https://"
                          />
                        </label>
                        <button className="button button-primary" type="submit">
                          <Icon name="check" />
                          {t("Označi kao objavljeno")}
                        </button>
                      </div>
                    </form>
                  </article>
                ))}
              </div>
            )
          ) : data.published.length === 0 ? (
            <div className={styles.gap}>
              <Empty icon="share" title={t("Još ništa nije objavljeno.")} />
            </div>
          ) : (
            <div className={styles.gap}>
              <AdminTable
                label={t("Objavljeno")}
                columns={[
                  { label: t("Djelatnost") },
                  { label: t("Objavljeno") },
                  { label: t("Link") },
                ]}
                rows={data.published.map((post) => ({
                  key: post.id,
                  name: post.business,
                  first: <b dir="auto">{post.business}</b>,
                  cells: [
                    [post.publishedAt ? bosnianDateTime(post.publishedAt) : "—", t("Objavljeno")],
                    [
                      post.link ? (
                        <a
                          key="l"
                          className={kit.textLink}
                          href={post.link}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("Pogledaj objavu")}
                        </a>
                      ) : (
                        "—"
                      ),
                      t("Link"),
                    ],
                  ],
                }))}
              />
            </div>
          )}
        </>
      )}
    </AdminScreen>
  );
}
