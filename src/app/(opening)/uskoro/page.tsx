import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { IntroOnce } from "../../../components/intro/IntroOnce";
import { UnderConstruction } from "../../../components/opening/UnderConstruction";
import { returnPath, sentWhileClosed } from "../../../lib/opening";
import { getTranslator } from "../../../server/i18n";
import { currentOpening, openingVisitor } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Uskoro otvaramo"), robots: { index: false, follow: false } };
}

/**
 * The page everyone but the administration sees in place of the app until it opens (see
 * lib/opening.ts for the rule, src/proxy.ts, which sends guests here, and
 * server/opening-gate.ts, which sends signed-in people here). It stands outside the app's frame
 * on purpose: no header, no dock, no footer.
 */
export default async function OpeningPage({
  searchParams,
}: {
  searchParams: Promise<{ od?: string | string[] }>;
}) {
  const opening = currentOpening();
  const now = Date.now();
  const { od } = await searchParams;
  const from = returnPath(od);
  // Open already: this address has nothing to show, so on to where the visitor was going.
  if (!opening.closed) redirect(from ?? "/");
  const visitor = await openingVisitor();
  // The administration is never held here; the app's pages let it through.
  const on = sentWhileClosed("opening", visitor);
  if (on) redirect(from ?? on);
  return (
    <main id="glavni-sadrzaj" data-fullscreen="true">
      {/* While closed the installed app opens here for a guest: the intro (/uvod) comes first, once. */}
      {visitor === "guest" && <IntroOnce />}
      <UnderConstruction
        opensAt={opening.opensAt}
        now={now}
        from={from}
        signedIn={visitor === "member"}
      />
    </main>
  );
}
