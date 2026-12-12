import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BlockedPeople } from "../../../components/account/BlockedPeople";
import styles from "../../../components/connections/people-search-page.module.css";
import { Icon } from "../../../components/Icon";
import { rowStyles } from "../../../components/ui/Rows";
import { blockedPeoplePath } from "../../../lib/account-blocks";
import { createAccountBlocksService } from "../../../server/account-blocks";
import { AccountAccessError, getAccountService } from "../../../server/auth/accounts";
import { getAuthDatabasePool, getAuthService } from "../../../server/auth/service";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Blokirani korisnici", {
  robots: { index: false, follow: false },
});

export default async function BlockedPeoplePage() {
  await requireOpen();
  const t = await getTranslator();
  // As drawn (prototype v5): the way back alone, then the big title.
  const head = (
    <header className={styles.head}>
      <Link className="ui-round" href="/nalog?odjeljak=postavke" aria-label={t("Postavke")}>
        <Icon name="chevron" data-back="" />
      </Link>
      <h1>{t("Blokirani korisnici")}</h1>
    </header>
  );
  try {
    const req = await headers();
    const auth = getAuthService(),
      pool = getAuthDatabasePool(),
      accountService = getAccountService();
    if (!auth || !pool || !accountService) throw new Error("account unavailable");
    const account = await accountService.read(req);
    const bound = new Headers(req);
    bound.set("X-AhiBizz-Account-ID", account.id);
    const blocks = await createAccountBlocksService(auth, pool).list(bound, 1);
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen}>
        {head}
        <BlockedPeople
          key={account.id}
          accountId={account.id}
          initial={blocks}
          note={t(
            "Blokada zaustavlja nove poruke i zahtjeve za prijateljstvo između vas. Ne dobija obavijest da je blokiran.",
          )}
        />
      </main>
    );
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(`/prijava?nastavi=${encodeURIComponent(blockedPeoplePath)}`);
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen}>
        {head}
        <p className={rowStyles.lead}>
          {t("Lista trenutno nije dostupna. Pokušaj ponovo kasnije.")}
        </p>
      </main>
    );
  }
}
