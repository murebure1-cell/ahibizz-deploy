import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AkcijaRedeem } from "../../../../components/akcije/AkcijaRedeem";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Akcija", { robots: { index: false } });

/**
 * The address in the QR code on the counter: a phone camera opens it. A guest signs in first and
 * comes back to the list of offers to scan again: the code lives 60 seconds, longer than a
 * sign-in takes.
 */
export default async function OfferScanPage({ params }: { params: Promise<{ token: string }> }) {
  await requireOpen();
  const t = await getTranslator();
  const token = (await params).token;
  const auth = getAuthService();
  const session = auth
    ? await auth.api.getSession({ headers: await headers() }).catch(() => null)
    : null;
  if (!session?.user) redirect(`/prijava?nastavi=${encodeURIComponent("/akcije")}`);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Akcija")}
        backHref="/akcije"
        backLabel={t("Akcije")}
        largeTitle={false}
      />
      <AkcijaRedeem accountId={session.user.id} token={token} />
    </main>
  );
}
