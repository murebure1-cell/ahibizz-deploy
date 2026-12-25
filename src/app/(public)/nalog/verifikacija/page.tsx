import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import styles from "../../../../components/account/logins.module.css";
import { Icon } from "../../../../components/Icon";
import { Row, RowGroup, rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import type { VerificationRequestState } from "../../../../lib/support-requests";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { getSupportRequests } from "../../../../server/support-requests";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Verifikacija profila", {
  robots: { index: false, follow: false },
});

const path = "/nalog/verifikacija";
const login = `/prijava?nastavi=${encodeURIComponent(path)}`;

async function ask() {
  "use server";
  await requireOpen();
  try {
    const service = getSupportRequests();
    if (!service) throw new AccountAccessError(503, "ACCOUNT_UNAVAILABLE");
    await service.requestVerification(await headers());
  } catch (error) {
    const status = error instanceof AccountAccessError ? error.status : 503;
    if (status === 401) redirect(login);
    // 409 is a profile verified in the meantime; the page says so by itself.
    if (status !== 409) redirect(`${path}?ishod=${status === 429 ? "previse" : "greska"}`);
  }
  // Draws the page again with the new state.
  revalidatePath(path);
}

/**
 * What profile verification checks, where the account stands and how to ask for it, from the
 * same service as the phone's screen. Administration decides by hand.
 */
export default async function VerificationPage({
  searchParams,
}: {
  searchParams: Promise<{ ishod?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const outcome = (await searchParams).ishod;
  let own: VerificationRequestState | null = null;
  try {
    own = (await getSupportRequests()?.verification(await headers())) ?? null;
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401) redirect(login);
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Verifikacija profila")}
        backHref="/nalog?odjeljak=postavke"
        backLabel={t("Postavke")}
      />
      {own ? (
        <>
          <div className={styles.hero}>
            <span className={styles.mark} aria-hidden="true">
              <Icon name="shield" />
            </span>
            <strong>
              {own.verified
                ? t("Tvoj profil je verifikovan.")
                : own.open
                  ? t("Tvoj profil još nije verifikovan.")
                  : t("Verifikacija je još u izradi.")}
            </strong>
            <p>
              {own.verified || own.open
                ? t("Oznaka pokazuje da je administracija ručno provjerila ko stoji iza profila.")
                : t("Uskoro ćeš ovdje moći zatražiti provjeru profila.")}
            </p>
          </div>
          {!own.open && own.state === "waiting" && (
            <p role="status" className={styles.feedback}>
              {t("Tvoj zahtjev je sačuvan. Ne moraš ga slati ponovo.")}
            </p>
          )}
          {(own.verified || own.open) && (
            <>
              <RowGroup title={t("Šta se provjerava")}>
                <Row
                  icon="mail"
                  title={t("Email")}
                  sub={own.emailVerified ? t("Potvrđen") : t("Nije potvrđen")}
                />
                <Row
                  icon="user"
                  title={t("Identitet")}
                  sub={t("Da si osoba za koju se predstavljaš")}
                />
                {own.businesses > 0 && (
                  <Row
                    icon="shop"
                    title={t("Vlasništvo djelatnosti")}
                    sub={t("Ako imaš djelatnost, da je zaista tvoja")}
                  />
                )}
              </RowGroup>
              <p className={styles.note}>
                {t(
                  "Administracija ti se javlja i dogovara provjeru. Oznaka se ne kupuje i ne dolazi s članarinom.",
                )}
              </p>
            </>
          )}
          {own.open && own.state === "waiting" && (
            <p role="status" className={styles.feedback}>
              {t("Zahtjev je poslan. Administracija će ga pregledati.")}
            </p>
          )}
          {own.open && own.state === "none" && (
            <>
              {outcome === "previse" && (
                <p role="alert" className={styles.feedback} data-kind="error">
                  {t("Previše zahtjeva u zadnjih 30 dana. Pokušaj kasnije.")}
                </p>
              )}
              {outcome === "greska" && (
                <p role="alert" className={styles.feedback} data-kind="error">
                  {t("Zahtjev nije poslan. Pokušaj ponovo.")}
                </p>
              )}
              <div className={styles.actions}>
                <form action={ask}>
                  <button type="submit" className={styles.primary}>
                    <Icon name="shield" />
                    {t("Zatraži verifikaciju")}
                  </button>
                </form>
              </div>
            </>
          )}
        </>
      ) : (
        <p className={styles.note}>{t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}</p>
      )}
    </main>
  );
}
