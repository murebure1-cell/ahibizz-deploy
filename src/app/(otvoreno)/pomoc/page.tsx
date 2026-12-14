import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import Link from "next/link";
import { HelpContact, HelpDesk } from "../../../components/content-hub/HelpDesk";
import styles from "../../../components/content-hub/help.module.css";
import { landingFaqItems } from "../../../components/landing/LandingFaq";
import { WebIcon } from "../../../components/landing/web-icons";
import { IS_PLAY_EDITION } from "../../../lib/distribution";
import {
  helpLinks,
  helpTopic,
  helpTopicContent,
  helpTopicIds,
  reportHelpPath,
} from "../../../lib/help-center";
import { msg } from "../../../lib/i18n/translate";
import { getAccountService } from "../../../server/auth/accounts";
import { getTranslator, indexedPage } from "../../../server/i18n";
import { closedToVisitor } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = indexedPage(
  "/pomoc",
  "AhiBizz pomoć",
  msg("Pronađi odgovor ili pošalji zahtjev AhiBizz podršci."),
);

/**
 * The help centre as the fifth version draws it (prototype "Web i ulaz", pomoc and pomoc/tema).
 * /pomoc is the centre itself; /pomoc?tema=… is one topic's answer with the other topics beside
 * it, and under it writing to support with that topic chosen (the app has linked topics and
 * /pomoc?tema=…#kontakt this way all along).
 */
export default async function HelpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslator();
  const account = await getAccountService()
    ?.read(await headers())
    .catch(() => undefined);
  const query = await searchParams;
  const topic = helpTopic(query.tema);
  // While the app is closed for the visitor nothing here leads into it.
  const closed = await closedToVisitor();
  const requestId = account ? randomUUID() : undefined;

  if (topic) {
    const content = helpTopicContent(topic, IS_PLAY_EDITION);
    const links = helpLinks(content.links, closed);
    return (
      <main id="glavni-sadrzaj">
        <div className={styles.page}>
          <nav className={styles.crumbs} aria-label={t("Pomoć")}>
            <Link href="/pomoc">{t("Pomoć")}</Link>
            <WebIcon name="next" size={14} />
            <span aria-current="page">{t(content.label)}</span>
          </nav>
          <div className={styles.article}>
            <article className={styles.reading}>
              <h1 className={styles.title}>{t(content.question)}</h1>
              <p className={styles.answerText}>{t(content.answer)}</p>
              {links.length > 0 && (
                <ul className={styles.links}>
                  {links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href}>{t(link.label)}</Link>
                    </li>
                  ))}
                </ul>
              )}
              <p className={styles.note}>
                <WebIcon name="info" />
                <span>
                  {t("Nisi našao odgovor? Piši nam preko kontakt forme.")}{" "}
                  <a href="#kontakt">{t("Kontakt")}</a>
                </span>
              </p>
            </article>
            <aside className={styles.side} aria-labelledby="pomoc-tema-teme">
              <h2 id="pomoc-tema-teme">{t("Teme")}</h2>
              <ul>
                {helpTopicIds.map((id) => (
                  <li key={id}>
                    <Link
                      href={`/pomoc?tema=${id}`}
                      aria-current={id === topic ? "page" : undefined}
                    >
                      <span>{t(helpTopicContent(id, IS_PLAY_EDITION).label)}</span>
                      <WebIcon name="next" size={16} />
                    </Link>
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        </div>
        <section
          className={styles.section}
          id="kontakt"
          aria-labelledby="pomoc-kontakt"
          data-line=""
        >
          <div className={styles.wrap}>
            <HelpContact
              key={`${account?.id ?? "gost"}:${topic}`}
              actor={account?.id}
              requestId={requestId}
              initialTopic={topic}
              titleId="pomoc-kontakt"
            />
          </div>
        </section>
      </main>
    );
  }

  return (
    <main id="glavni-sadrzaj">
      <HelpDesk
        key={account?.id ?? "gost"}
        actor={account?.id}
        requestId={requestId}
        closed={closed}
        questions={await landingFaqItems(closed)}
      />
      <nav className={`${styles.wrap} ${styles.after}`} aria-label={t("Dodatni izvori pomoći")}>
        <ul className={styles.rows} data-flush="">
          {!closed && (
            <li>
              <Link href="/blog">
                <WebIcon name="book" />
                <span>{t("Vodiči na blogu")}</span>
                <WebIcon name="next" size={18} />
              </Link>
            </li>
          )}
          <li>
            <Link href="/pravila-zajednice">
              <WebIcon name="shield" />
              <span>{t("Pravila zajednice")}</span>
              <WebIcon name="next" size={18} />
            </Link>
          </li>
          <li>
            <Link href="/privatnost">
              <WebIcon name="key" />
              <span>{t("Privatnost")}</span>
              <WebIcon name="next" size={18} />
            </Link>
          </li>
          <li>
            <Link href={reportHelpPath}>
              <WebIcon name="warning" />
              <span>{t("Kako prijaviti sadržaj")}</span>
              <WebIcon name="next" size={18} />
            </Link>
          </li>
        </ul>
      </nav>
    </main>
  );
}
