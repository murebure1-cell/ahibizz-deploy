import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "../../../../components/account/logins.module.css";
import { Icon } from "../../../../components/Icon";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import {
  type MyLogins,
  MyLoginsError,
  readMyLogins,
  unlinkMyGoogle,
} from "../../../../server/auth/my-logins";
import { getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Google nalog", { robots: { index: false, follow: false } });

const path = "/nalog/google";
const back = "/nalog?odjeljak=postavke";
const login = `/prijava?nastavi=${encodeURIComponent(path)}`;

async function unlink() {
  "use server";
  const auth = getAuthService();
  let outcome = "odvojeno";
  try {
    if (!auth) throw new MyLoginsError(503, "UNAVAILABLE");
    await unlinkMyGoogle(auth, await headers());
  } catch (error) {
    if (error instanceof MyLoginsError && error.status === 401) redirect(login);
    const code = error instanceof MyLoginsError ? error.code : "";
    outcome =
      code === "PASSWORD_REQUIRED" ? "lozinka" : code === "SIGN_IN_AGAIN" ? "ponovo" : "greska";
  }
  redirect(`${path}?ishod=${outcome}`);
}

/** Whether Google sign-in is attached to this account, and a way to detach it. */
export default async function GoogleSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ ishod?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const outcome = (await searchParams).ishod;
  const auth = getAuthService();
  let logins: MyLogins | null = null;
  if (auth) {
    try {
      logins = await readMyLogins(auth, await headers());
    } catch (error) {
      if (error instanceof MyLoginsError && error.status === 401) redirect(login);
    }
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar title={t("Google nalog")} backHref={back} backLabel={t("Postavke")} />
      {logins && (
        <p className={rowStyles.lead}>
          {logins.google
            ? t("Prijavljuješ se jednim dodirom preko Googlea.")
            : t("Poveže se sam kad se prijaviš Googleom s istom potvrđenom adresom.")}
        </p>
      )}
      {outcome === "odvojeno" && (
        <p role="status" className={styles.feedback}>
          {t("Google prijava je odvojena. Prijavljuješ se emailom i lozinkom.")}
        </p>
      )}
      {outcome === "lozinka" && (
        <p role="alert" className={styles.feedback} data-kind="error">
          {t("Prije odvajanja postavi lozinku, da se možeš prijaviti emailom.")}
        </p>
      )}
      {outcome === "ponovo" && (
        <p role="alert" className={styles.feedback} data-kind="error">
          {t("Radi sigurnosti se prvo odjavi i ponovo prijavi, pa odvoji Google nalog.")}
        </p>
      )}
      {outcome === "greska" && (
        <p role="alert" className={styles.feedback} data-kind="error">
          {t("Promjena nije potvrđena. Pokušaj kasnije.")}
        </p>
      )}
      {logins ? (
        <>
          <RowGroup>
            {/* Two plain rows with their state at the end, as drawn ("google"). */}
            <Row
              title={t("Google nalog")}
              end={
                logins.google ? (
                  <RowPill kind="ok">{t("Povezan")}</RowPill>
                ) : (
                  <RowPill kind="off">{t("Nije povezan")}</RowPill>
                )
              }
            />
            <Row
              title={t("Lozinka")}
              href={logins.password ? "/nalog/lozinka" : "/zaboravljena-lozinka"}
              end={
                logins.password ? (
                  <RowPill kind="ok">{t("Postavljena")}</RowPill>
                ) : (
                  <RowPill kind="off">{t("Nije postavljena")}</RowPill>
                )
              }
            />
          </RowGroup>
          <p className={rowStyles.footnote}>{t("AhiBizz ne vidi tvoju Google lozinku.")}</p>
          {logins.google &&
            (logins.password ? (
              // Detaching is a red row in its own group, as drawn ("google").
              <section className={rowStyles.group}>
                <form action={unlink} className={rowStyles.card}>
                  <button type="submit" className={rowStyles.row} data-tone="danger">
                    <Icon name="close" className={rowStyles.icon} />
                    <span className={rowStyles.text}>
                      <span className={rowStyles.title}>{t("Odvoji Google nalog")}</span>
                    </span>
                  </button>
                </form>
              </section>
            ) : (
              <>
                <p className={rowStyles.footnote}>
                  {t("Prije odvajanja postavi lozinku, da se možeš prijaviti emailom.")}
                </p>
                <div className={rowStyles.actions}>
                  <Link
                    href="/zaboravljena-lozinka"
                    className="button button-primary"
                    prefetch={false}
                  >
                    {t("Postavi lozinku")}
                  </Link>
                </div>
              </>
            ))}
        </>
      ) : (
        <p className={rowStyles.footnote}>{t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}</p>
      )}
    </main>
  );
}
