import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { EmptyState } from "../../../../components/EmptyState";
import { RowPill, rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { ownQuestionsPath } from "../../../../lib/activity";
import { localDate } from "../../../../lib/display-date";
import { helpTicketLabel } from "../../../../lib/help-center";
import type { OwnQuestion } from "../../../../lib/support-requests";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getLocale, getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { getSupportRequests } from "../../../../server/support-requests";
import styles from "./questions.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Moja pitanja", {
  robots: { index: false, follow: false },
});

/** "Moja pitanja": what the member asked through Pomoć and what came back, newest first. */
export default async function OwnQuestionsPage() {
  await requireOpen();
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  let questions: OwnQuestion[] | undefined;
  try {
    questions = await getSupportRequests()?.own(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(`/prijava?nastavi=${encodeURIComponent(ownQuestionsPath)}`);
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar title={t("Moja pitanja")} backHref="/pomoc" backLabel={t("Pomoć")} />
      {!questions && (
        <p className={rowStyles.lead} role="status">
          {t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}
        </p>
      )}
      {questions?.length === 0 && (
        <EmptyState
          icon="message"
          title={t("Još nemaš pitanja")}
          text={t("Pitanje pošalješ iz Pomoći, a odgovor stigne ovdje i na email.")}
          action={{ href: "/pomoc", label: t("Pomoć") }}
        />
      )}
      {questions?.map(({ id, reference, details, answer, askedAt, closedAt }) => (
        <article key={id} id={id} className={`${rowStyles.infoCard} ${styles.question}`}>
          <header>
            <h2>{t(helpTicketLabel(reference))}</h2>
            <time dateTime={askedAt.toISOString()}>{localDate(askedAt, locale)}</time>
          </header>
          <p dir="auto">{details}</p>
          {answer ? (
            <section className={styles.answer} aria-label={t("Odgovor podrške")}>
              <h3>{t("Odgovor podrške")}</h3>
              <p dir="auto">{answer}</p>
            </section>
          ) : (
            <RowPill kind={closedAt ? "off" : "wait"}>
              {closedAt ? t("Zatvoreno") : t("Čeka odgovor")}
            </RowPill>
          )}
        </article>
      ))}
    </main>
  );
}
