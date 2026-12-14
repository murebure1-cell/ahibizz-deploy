import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { InviteBusiness } from "../../../../components/account/InviteBusiness";
import styles from "../../../../components/account/logins.module.css";
import { Icon } from "../../../../components/Icon";
import { Row, RowGroup, rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { invitePath } from "../../../../lib/invite";
import { getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Pozovi djelatnost", {
  robots: { index: false, follow: false },
});

/**
 * "Pozovi djelatnost": what the invitation is and the link to registration, to share or copy.
 * AhiBizz sends nothing itself and the invitation carries no reward (fifth version; Airbnb's
 * "Refer a host" as the model, without its promise of one).
 */
export default async function InvitePage() {
  await requireOpen();
  const t = await getTranslator();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(invitePath)}`);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar title={t("Pozovi djelatnost")} backHref="/nalog" backLabel={t("Nazad")} />
      <p className={rowStyles.lead}>
        {t("Poznaješ djelatnost koje još nema na AhiBizzu? Pošalji joj link za registraciju.")}
      </p>
      <InviteBusiness />
      <div className={styles.info}>
        <Icon name="info" aria-hidden="true" />
        <div>
          <strong>{t("Link šalješ ti")}</strong>
          <p>
            {t(
              "AhiBizz ne šalje poruke ni emailove u tvoje ime. Za poziv nema nagrade ni obaveze.",
            )}
          </p>
        </div>
      </div>
      <RowGroup title={t("Kako ide")}>
        <Row
          icon="share"
          title={t("Pošalješ link")}
          sub={t("Porukom, emailom ili kako ti odgovara")}
        />
        <Row
          icon="user"
          title={t("Vlasnik pravi nalog")}
          sub={t("Registruje se i dodaje svoju djelatnost")}
        />
        <Row
          icon="shield"
          title={t("Administracija pregleda profil")}
          sub={t("Djelatnost se vidi kad je profil odobren")}
        />
      </RowGroup>
    </main>
  );
}
