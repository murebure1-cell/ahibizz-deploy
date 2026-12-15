import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SavedSearchList } from "../../../components/favorites/SavedSearches";
import styles from "../../../components/favorites/saved-searches.module.css";
import { Icon } from "../../../components/Icon";
import { rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { AccountAccessError } from "../../../server/auth/accounts";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
import { readSavedSearches } from "../../../server/saved-search";
export const dynamic = "force-dynamic";
export const generateMetadata = titled("Sačuvane pretrage");
/** "Sačuvane pretrage" as drawn (OstaloNovoApp, 2026-12-14): the bar, the saved chips, the list. */
export default async function SavedSearchPage() {
  await requireOpen();
  const t = await getTranslator();
  let result: Awaited<ReturnType<typeof readSavedSearches>> | undefined;
  try {
    result = await readSavedSearches(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect("/prijava?nastavi=%2Fsacuvane-pretrage");
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Sačuvane pretrage")}
        backHref="/nalog?odjeljak=sacuvani"
        backLabel={t("Sačuvano")}
      />
      <nav className={styles.chips} aria-label={t("Sačuvano")}>
        <Link href="/pretraga">
          <Icon name="search" />
          {t("Nova pretraga")}
        </Link>
        <Link href="/nalog?odjeljak=sacuvani">
          <Icon name="heart" />
          {t("Sačuvane djelatnosti")}
        </Link>
        <Link href="/blog?sacuvano=1">
          <Icon name="doc" />
          {t("Sačuvani članci")}
        </Link>
      </nav>
      {result ? (
        <SavedSearchList
          key={result.accountId}
          accountId={result.accountId}
          initial={result.searches}
        />
      ) : (
        <p className={rowStyles.footnote} role="status">
          {t("Pretrage trenutno nisu dostupne. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </p>
      )}
    </main>
  );
}
