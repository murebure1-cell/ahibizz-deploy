import { headers } from "next/headers";
import { redirect } from "next/navigation";
import form from "../../../../components/account/form.module.css";
import { SubScreen } from "../../../../components/account/SubScreen";
import screen from "../../../../components/account/screen.module.css";
import { EmptyState } from "../../../../components/EmptyState";
import { PostHead, PostPicture } from "../../../../components/marketing/SocialPost";
import styles from "../../../../components/marketing/social-posts.module.css";
import { Row, RowGroup } from "../../../../components/ui/Rows";
import { bosnianDateTime } from "../../../../lib/display-date";
import { msg } from "../../../../lib/i18n/translate";
import { membershipPath } from "../../../../lib/packages";
import { marketingPath, type SocialPost } from "../../../../lib/social-posts";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { boundToOperator } from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";
import { getSocialPosts } from "../../../../server/social-posts";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Marketing");

const notices: Record<string, { text: string; bad: boolean }> = {
  odobreno: { text: msg("Objava je odobrena. Administracija je objavljuje uskoro."), bad: false },
  odbijeno: { text: msg("Objava je odbijena i neće biti objavljena."), bad: false },
  provjeri: { text: msg("Odluka nije sačuvana. Pokušaj ponovo."), bad: true },
};

async function decide(form: FormData, approve: boolean) {
  let notice = approve ? "odobreno" : "odbijeno";
  try {
    const posts = getSocialPosts();
    if (!posts) throw new AccountAccessError(503, "UNAVAILABLE");
    await posts.decide(
      boundToOperator(await headers(), form.get("account")),
      form.get("id"),
      approve,
      form.get("text"),
    );
  } catch {
    notice = "provjeri";
  }
  redirect(`${marketingPath}?poruka=${notice}`);
}
async function approve(form: FormData) {
  "use server";
  await decide(form, true);
}
async function refuse(form: FormData) {
  "use server";
  await decide(form, false);
}

/**
 * "Marketing" (prototype screen "marketing"): the posts AhiBizz prepared for its Facebook and
 * Instagram from the owner's businesses. Nothing is published without approval.
 */
export default async function MarketingPage({
  searchParams,
}: {
  searchParams: Promise<{ poruka?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const { poruka } = await searchParams;
  const shown = typeof poruka === "string" ? notices[poruka] : undefined;
  let data: Awaited<ReturnType<NonNullable<ReturnType<typeof getSocialPosts>>["own"]>> | null =
    null;
  try {
    data = (await getSocialPosts()?.own(await headers())) ?? null;
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(marketingPath)}`);
  }
  const waiting = data?.posts.filter((post) => post.status === "waiting") ?? [];
  const rest = data?.posts.filter((post) => post.status !== "waiting") ?? [];
  const states: Record<SocialPost["status"], string> = {
    waiting: t("Čeka tebe"),
    approved: t("Odobreno, čeka objavu"),
    published: t("Objavljeno"),
    refused: t("Odbijeno"),
  };
  const tones: Record<SocialPost["status"], "wait" | "ok" | "error"> = {
    waiting: "wait",
    approved: "ok",
    published: "ok",
    refused: "error",
  };
  return (
    <main id="glavni-sadrzaj" className={screen.screen}>
      <SubScreen
        title={t("Marketing")}
        backHref="/nalog"
        intro={
          !data
            ? t("Ovo trenutno nije dostupno. Pokušaj kasnije.")
            : data.perMonth > 0
              ? t(
                  "AhiBizz priprema objave tvojih djelatnosti za svoj Facebook i Instagram, {count} mjesečno. Ništa ne ide bez tvog odobrenja.",
                  { count: data.perMonth },
                )
              : t(
                  "Objave na AhiBizz Facebooku i Instagramu dolaze uz članarine Startup i Business.",
                )
        }
      >
        {data && (
          <div>
            {data.perMonth === 0 && (
              <RowGroup>
                <Row icon="star" title={t("Pogledaj članarine")} href={membershipPath} />
              </RowGroup>
            )}
            {shown && (
              <p
                className={styles.notice}
                data-bad={shown.bad ? "" : undefined}
                role={shown.bad ? "alert" : "status"}
              >
                {t(shown.text)}
              </p>
            )}
            {data.perMonth > 0 && data.posts.length === 0 && (
              <EmptyState
                icon="megaphone"
                title={t("Još nema objava")}
                text={t("Prva objava se priprema kad objaviš djelatnost na AhiBizzu.")}
              />
            )}
            {waiting.map((post) => (
              <article key={post.id} className={styles.post}>
                <PostHead post={post} state={states[post.status]} tone={tones[post.status]} />
                <PostPicture post={post} empty={t("Djelatnost još nema fotografiju.")} />
                <form action={approve} className={styles.body}>
                  <input type="hidden" name="account" value={data.accountId} />
                  <input type="hidden" name="id" value={post.id} />
                  <label className={form.frame}>
                    <span className={form.name}>{t("Tekst objave")}</span>
                    <textarea
                      name="text"
                      defaultValue={post.body}
                      maxLength={1000}
                      required
                      dir="auto"
                    />
                  </label>
                  <p className={styles.meta}>{t("Tekst možeš promijeniti prije odobrenja.")}</p>
                  <div className={styles.actions}>
                    <button
                      className={`button ${styles.outline}`}
                      type="submit"
                      formAction={refuse}
                      formNoValidate
                    >
                      {t("Odbij")}
                    </button>
                    <button className="button button-primary" type="submit">
                      {t("Odobri")}
                    </button>
                  </div>
                </form>
              </article>
            ))}
            {rest.map((post) => (
              <article key={post.id} className={styles.post}>
                <PostHead post={post} state={states[post.status]} tone={tones[post.status]} />
                <PostPicture post={post} empty={t("Djelatnost još nema fotografiju.")} />
                <div className={styles.body}>
                  <p className={styles.text} dir="auto">
                    {post.body}
                  </p>
                  {post.status === "published" && (
                    <p className={styles.meta}>
                      {t("Objavljeno")} {post.publishedAt ? bosnianDateTime(post.publishedAt) : ""}
                      {post.link && (
                        <>
                          {" · "}
                          <a href={post.link} target="_blank" rel="noopener noreferrer">
                            {t("Pogledaj objavu")}
                          </a>
                        </>
                      )}
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </SubScreen>
    </main>
  );
}
