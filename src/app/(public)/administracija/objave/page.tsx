import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminScreen, AdminUnavailable } from "../../../../components/admin/AdminScreen";
import styles from "../../../../components/admin/content-admin.module.css";
import { CopyPostText } from "../../../../components/marketing/CopyPostText";
import { PanelItem, PanelList, PanelSection, panel } from "../../../../components/ui/Panel";
import { contentBack } from "../../../../lib/admin-navigation";
import { bosnianDateTime } from "../../../../lib/display-date";
import { socialPostsAdminPath } from "../../../../lib/social-posts";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { boundToOperator } from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";
import { getSocialPosts } from "../../../../server/social-posts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Instagram i Facebook" };

const notices: Record<string, { text: string; bad: boolean }> = {
  objavljeno: { text: "Označeno kao objavljeno. Vlasnik to vidi u Marketingu.", bad: false },
  link: { text: "Link mora počinjati s https://.", bad: true },
  provjeri: { text: "Odluka nije sačuvana. Pokušaj ponovo.", bad: true },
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
  if (!data) return <AdminUnavailable title="Instagram i Facebook" back={contentBack} />;
  return (
    <AdminScreen
      title="Instagram i Facebook"
      back={contentBack}
      lead={`Objave koje su vlasnici odobrili. Kopiraj tekst, preuzmi sliku, objavi na AhiBizz Facebooku i Instagramu, pa označi kao objavljeno. Čeka vlasnike: ${data.waiting}.`}
    >
      {shown && (
        <p className={shown.bad ? panel.error : panel.done} role={shown.bad ? "alert" : "status"}>
          {shown.text}
        </p>
      )}
      <PanelSection title="Čekaju objavljivanje" count={data.ready.length}>
        {data.ready.length > 0 ? (
          <div className={styles.cards}>
            {data.ready.map((post) => (
              <article key={post.id} className={panel.card}>
                <div className={styles.about}>
                  <div>
                    <h3 dir="auto">{post.business}</h3>
                    <p dir="auto">{post.owner}</p>
                  </div>
                </div>
                <p className={styles.words} dir="auto">
                  {post.body}
                </p>
                <div className={styles.actions}>
                  <CopyPostText text={post.body} className={panel.quiet ?? ""} />
                  {post.image && (
                    <a
                      className={panel.quiet}
                      href={`/api/objave/${post.id}/slika`}
                      download
                      target="_blank"
                      rel="noopener"
                    >
                      Preuzmi sliku
                    </a>
                  )}
                </div>
                <form action={publish} className={styles.actions}>
                  <input type="hidden" name="operator" value={data.operatorId} />
                  <input type="hidden" name="id" value={post.id} />
                  <label className={panel.field}>
                    <span>Link objave (nije obavezan)</span>
                    <input
                      className={panel.input}
                      name="link"
                      type="url"
                      inputMode="url"
                      placeholder="https://"
                    />
                  </label>
                  <button className={panel.main} type="submit">
                    Označi kao objavljeno
                  </button>
                </form>
              </article>
            ))}
          </div>
        ) : (
          <div className={panel.list}>
            <p className={panel.empty}>Nijedna objava ne čeka objavljivanje.</p>
          </div>
        )}
      </PanelSection>
      {data.published.length > 0 && (
        <PanelSection title="Posljednje objavljene">
          <PanelList>
            {data.published.map((post) => (
              <PanelItem
                key={post.id}
                title={<bdi>{post.business}</bdi>}
                sub={post.publishedAt && bosnianDateTime(post.publishedAt)}
                end={
                  post.link && (
                    <a
                      className={panel.link}
                      href={post.link}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Pogledaj objavu
                    </a>
                  )
                }
              />
            ))}
          </PanelList>
        </PanelSection>
      )}
    </AdminScreen>
  );
}
