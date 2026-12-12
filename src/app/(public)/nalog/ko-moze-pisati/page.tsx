import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MessagePolicyScreen } from "../../../../components/account/PrivacyScreens";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { messagePolicyPath } from "../../../../lib/message-policy";
import { getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Ko ti može pisati", {
  robots: { index: false, follow: false },
});

/** Ko ti može pisati, reached from Postavke. */
export default async function Page() {
  await requireOpen();
  const t = await getTranslator();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(messagePolicyPath)}`);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Ko ti može pisati")}
        backHref="/nalog?odjeljak=postavke"
        backLabel={t("Postavke")}
      />
      <p className={rowStyles.lead}>
        {t("Vrijedi za lične poruke. Poruke tvojoj djelatnosti stižu odvojeno.")}
      </p>
      <MessagePolicyScreen accountId={session.user.id} />
    </main>
  );
}
