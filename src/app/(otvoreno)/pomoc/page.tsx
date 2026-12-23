import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { HelpDesk } from "../../../components/content-hub/HelpDesk";
import styles from "../../../components/content-hub/help-desk.module.css";
import { Row, rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { ownQuestionsPath } from "../../../lib/activity";
import { helpTopic, reportHelpPath } from "../../../lib/help-center";
import { msg } from "../../../lib/i18n/translate";
import { getAccountService } from "../../../server/auth/accounts";
import { getTranslator, indexedPage } from "../../../server/i18n";
import { closedToVisitor } from "../../../server/opening-gate";
import { placeBack } from "../../../server/screen-back";

export const dynamic = "force-dynamic";
export const generateMetadata = indexedPage(
  "/pomoc",
  "AhiBizz pomoć",
  msg("Pronađi odgovor ili pošalji zahtjev AhiBizz podršci."),
);

/** The help centre as drawn (canvas OstaloApp, pomoc): the bar, the desk and the texts around it. */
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
  const back = await placeBack();
  return (
    <main id="glavni-sadrzaj" className={`${rowStyles.screen} ${styles.page}`}>
      <ScreenBar
        title={t("Pomoć")}
        backHref={closed ? "/" : back.href}
        backLabel={closed ? t("Početna") : t(back.label)}
      />
      <HelpDesk
        key={`${account?.id ?? "gost"}:${topic ?? ""}`}
        actor={account?.id}
        requestId={account ? randomUUID() : undefined}
        initialTopic={topic}
        closed={closed}
      />
      <nav className={rowStyles.group} aria-label={t("Dodatni izvori pomoći")}>
        <div className={rowStyles.card}>
          {account && !closed && (
            <Row href={ownQuestionsPath} icon="message" title={t("Moja pitanja")} />
          )}
          {!closed && <Row href="/blog" icon="book" title={t("Vodiči na blogu")} />}
          <Row href="/pravila-zajednice" icon="doc" title={t("Pravila zajednice")} />
          <Row href="/privatnost" icon="lock" title={t("Privatnost")} />
          <Row href={reportHelpPath} icon="shield" title={t("Kako prijaviti sadržaj")} />
        </div>
      </nav>
    </main>
  );
}
