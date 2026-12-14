import { redirect } from "next/navigation";
import { StoryViewer } from "../../../../components/reels/StoryViewer";
import { themeColors } from "../../../../lib/appearance";
import { businessUuid } from "../../../../lib/business-today";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { listPublicReels } from "../../../../server/reels/service";
import { currentReelViewer } from "../../../../server/reels/viewer";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Reels djelatnosti", {
  robots: { index: false, follow: false },
});
export const viewport = { themeColor: themeColors.dark, viewportFit: "cover" as const };

/**
 * A business's live Reels as a story, oldest first, opened from the ring on its profile or on its
 * owner's personal profile. "?osoba=<id>" returns to that personal profile when it ends, and
 * "?iz=pocetna" to Istraži, where "Reels danas" opened it (prototype v5).
 */
export default async function StoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ osoba?: string | string[]; iz?: string | string[] }>;
}) {
  await requireOpen();
  const [{ id }, { osoba, iz }] = await Promise.all([params, searchParams]);
  const businessId = id.toLowerCase();
  if (!businessUuid(businessId)) redirect("/reels");
  const person = typeof osoba === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(osoba) ? osoba : null;
  const closeHref = person
    ? `/ljudi/${encodeURIComponent(person)}`
    : iz === "pocetna"
      ? "/pocetna"
      : `/djelatnosti/${businessId}`;
  const reels = await listPublicReels(businessId, 20, 0, await currentReelViewer()).catch(() => []);
  if (!reels.length) redirect(closeHref);
  return <StoryViewer reels={[...reels].reverse()} closeHref={closeHref} />;
}
