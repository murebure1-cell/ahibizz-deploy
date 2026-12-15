import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CopyPostText } from "../../../../components/marketing/CopyPostText";
import { PostHead, PostPicture } from "../../../../components/marketing/SocialPost";
import styles from "../../../../components/marketing/social-posts.module.css";
import { RowGroup, rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { adminSectionPath } from "../../../../lib/admin-navigation";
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
  searchParams: Promise<{ poruka?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const { poruka } = await searchParams;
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
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Objave za mreže")}
        backHref={adminSectionPath("content")}
        backLabel={t("Sadržaj")}
      />
      {!data ? (
        <p className={styles.notice} data-bad="" role="alert">
          {t(
            "Administracija trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.",
          )}
        </p>
      ) : (
        <>
          <p className={rowStyles.lead}>
            {t(
              "Objave koje su vlasnici odobrili. Kopiraj tekst, preuzmi sliku, objavi na AhiBizz Facebooku i Instagramu, pa označi kao objavljeno. Čeka vlasnike: {count}.",
              { count: data.waiting },
            )}
          </p>
          {shown && (
            <p
              className={styles.notice}
              data-bad={shown.bad ? "" : undefined}
              role={shown.bad ? "alert" : "status"}
            >
              {t(shown.text)}
            </p>
          )}
          {data.ready.length === 0 && (
            <p className={rowStyles.lead}>{t("Nijedna objava ne čeka objavljivanje.")}</p>
          )}
          {data.ready.map((post) => (
            <article key={post.id} className={styles.post}>
              <PostHead post={post} state={post.owner} />
              <PostPicture post={post} empty={t("Djelatnost još nema fotografiju.")} />
              <form action={publish} className={styles.body}>
                <input type="hidden" name="operator" value={data.operatorId} />
                <input type="hidden" name="id" value={post.id} />
                <p className={styles.text} dir="auto">
                  {post.body}
                </p>
                <div className={styles.actions}>
                  <CopyPostText text={post.body} className={`button ${styles.secondary}`} />
                  {post.image && (
                    <a
                      className={`button ${styles.secondary}`}
                      href={`/api/objave/${post.id}/slika`}
                      download
                      target="_blank"
                      rel="noopener"
                    >
                      {t("Preuzmi sliku")}
                    </a>
                  )}
                </div>
                <label className={styles.label}>
                  {t("Link objave (nije obavezan)")}
                  <input name="link" type="url" inputMode="url" placeholder="https://" />
                </label>
                <button className="button button-primary" type="submit">
                  {t("Označi kao objavljeno")}
                </button>
              </form>
            </article>
          ))}
          {data.published.length > 0 && (
            <RowGroup title={t("Objavljeno")}>
              {data.published.map((post) => (
                <p key={post.id} className={styles.meta} style={{ padding: "12px 16px" }}>
                  <strong>{post.business}</strong> ·{" "}
                  {post.publishedAt ? bosnianDateTime(post.publishedAt) : ""}
                  {post.link && (
                    <>
                      {" · "}
                      <a href={post.link} target="_blank" rel="noopener noreferrer">
                        {t("Pogledaj objavu")}
                      </a>
                    </>
                  )}
                </p>
              ))}
            </RowGroup>
          )}
        </>
      )}
    </main>
  );
}
