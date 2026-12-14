import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "../../../../components/account/logins.module.css";
import { Icon } from "../../../../components/Icon";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { localDate } from "../../../../lib/display-date";
import {
  mayRequestVerification,
  verificationPath,
  verificationRequestPath,
  verificationSteps,
} from "../../../../lib/profile-verification";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { getLocale, getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { readVerificationState } from "../../../../server/profile-verification-state";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Verifikacija profila", {
  robots: { index: false, follow: false },
});

/**
 * Where the member's verification stands and the steps to it: the request, the check by hand,
 * the mark. The administration decides; the mark is never bought and never comes with a
 * membership, credits or promotion.
 */
export default async function VerificationPage() {
  await requireOpen();
  const t = await getTranslator();
  const locale = await getLocale();
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(verificationPath)}`);
  const state = pool ? await readVerificationState(pool, session.user.id) : null;
  // A date inside a sentence that brings its own full stop.
  const day = (value: string) => localDate(value, locale).replace(/\.$/, "");
  const steps = state ? verificationSteps(state) : null;
  const pill = (index: 0 | 1 | 2) =>
    steps?.[index] === "done" ? (
      <RowPill kind="ok">{t("Gotovo")}</RowPill>
    ) : steps?.[index] === "now" && state?.kind === "waiting" ? (
      <RowPill kind="wait">{t("U toku")}</RowPill>
    ) : undefined;
  const sent = state?.kind === "waiting" ? state.sentAt : null;
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Verifikacija profila")}
        backHref="/nalog?odjeljak=postavke"
        backLabel={t("Postavke")}
      />
      {/* Where the profile stands, in a soft card at the top, as drawn ("verifikacija"). */}
      <div
        className={`${rowStyles.infoCard} ${styles.status}`}
        data-verification={state?.kind ?? "unknown"}
      >
        <Icon name="shield" aria-hidden="true" />
        <div>
          {state?.kind === "verified" ? (
            <>
              <strong>{t("Tvoj profil je verifikovan.")}</strong>
              <p>
                {state.since
                  ? t("Oznaka je dodijeljena {date}.", { date: day(state.since) })
                  : t(
                      "Oznaka pokazuje da je administracija ručno provjerila ko stoji iza profila.",
                    )}
              </p>
            </>
          ) : state?.kind === "waiting" ? (
            <>
              <strong>{t("Zahtjev je poslan {date}.", { date: day(state.sentAt) })}</strong>
              <p>{t("Administracija ti se javlja na email naloga i dogovara provjeru.")}</p>
            </>
          ) : state?.kind === "withdrawn" ? (
            <>
              <strong>{t("Oznaka je uklonjena {date}.", { date: day(state.at) })}</strong>
              {state.reason && <p dir="auto">{t("Razlog: {reason}", { reason: state.reason })}</p>}
              <p>{t("Možeš poslati novi zahtjev.")}</p>
            </>
          ) : state?.kind === "closed" ? (
            <>
              <strong>
                {t("Zahtjev od {date} je zatvoren bez oznake.", { date: day(state.sentAt) })}
              </strong>
              <p>{t("Možeš poslati novi zahtjev.")}</p>
            </>
          ) : (
            <>
              <strong>{t("Tvoj profil još nije verifikovan.")}</strong>
              <p>
                {t("Oznaka pokazuje da je administracija ručno provjerila ko stoji iza profila.")}
              </p>
            </>
          )}
        </div>
      </div>
      <RowGroup title={t("Koraci")}>
        <Row
          icon="mail"
          title={t("Zahtjev")}
          sub={
            sent
              ? t("Poslan {date}", { date: day(sent) })
              : t("Šalješ ga administraciji u tri kratka koraka")
          }
          end={pill(0)}
        />
        <Row
          icon="shield"
          title={t("Provjera")}
          sub={t("Administracija ti se javlja i ručno provjerava")}
          end={pill(1)}
        />
        <Row
          icon="approve"
          title={t("Oznaka")}
          sub={t("Vidi se na profilu kad administracija odobri")}
          end={pill(2)}
        />
      </RowGroup>
      <RowGroup title={t("Šta se provjerava")}>
        <Row icon="user" title={t("Identitet")} sub={t("Da si osoba za koju se predstavljaš")} />
        <Row
          icon="shop"
          title={t("Vlasništvo djelatnosti")}
          sub={t("Ako imaš djelatnost, da je zaista tvoja")}
        />
      </RowGroup>
      {state && mayRequestVerification(state) && (
        <div className={rowStyles.actions}>
          <Link href={verificationRequestPath} className="button button-primary" prefetch={false}>
            {state.kind === "none" ? t("Zatraži verifikaciju") : t("Pošalji novi zahtjev")}
          </Link>
        </div>
      )}
      {/* Without the database the state is unknown: the old way to ask, through support, stays. */}
      {!state && (
        <div className={rowStyles.actions}>
          <Link href="/pomoc?tema=nalog#kontakt" className="button button-primary" prefetch={false}>
            {t("Zatraži verifikaciju")}
          </Link>
        </div>
      )}
      <p className={rowStyles.footnote}>
        {t("Oznaka se ne kupuje i ne dolazi s članarinom, kreditima ni isticanjem.")}
      </p>
    </main>
  );
}
