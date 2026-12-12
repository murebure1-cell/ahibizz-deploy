import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ProbaCheckoutPage } from "../../../../../components/billing/ProbaCheckout";
import {
  isProbaCheckoutId,
  type ProbaCheckoutView,
  probaCheckoutPath,
} from "../../../../../lib/proba-checkout";
import { getAuthService } from "../../../../../server/auth/service";
import {
  probaCheckoutService,
  probaCheckoutView,
} from "../../../../../server/billing/proba-checkout";
import { titled } from "../../../../../server/i18n";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Probno plaćanje", {
  robots: { index: false, follow: false },
});

/**
 * The trial app's checkout (docs/handover/PROBA.md, part 7): the address its simulator hands out
 * where Dodo hands out its own checkout page. The payment screens draw the same panel in place
 * of Dodo's frame; this page is the address opened by itself. Nothing is charged here, and the
 * page is absent (404) everywhere but on the trial app without Dodo settings of its own. A
 * session is shown only to the account whose order it belongs to.
 */
export default async function ProbaCheckoutRoute({ params }: { params: Promise<{ id: string }> }) {
  await requireOpen();
  const service = probaCheckoutService();
  if (service === "off" || !service) notFound();
  const { id } = await params;
  if (!isProbaCheckoutId(id)) notFound();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(probaCheckoutPath(id))}`);
  let view: ProbaCheckoutView | null = null;
  try {
    view = await probaCheckoutView(service, id, session.user.id);
  } catch {
    view = null;
  }
  if (!view) notFound();
  return (
    <main id="glavni-sadrzaj">
      <ProbaCheckoutPage view={view} />
    </main>
  );
}
