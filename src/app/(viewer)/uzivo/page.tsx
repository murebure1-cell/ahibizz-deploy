import { redirect } from "next/navigation";
import { LiveScreen } from "../../../components/live/LiveScreen";
import { themeColors } from "../../../lib/appearance";
import { homePath } from "../../../lib/front-page";
import { titled } from "../../../server/i18n";
import { readLiveTotals } from "../../../server/live-totals";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("AhiBizz uživo");
export const viewport = { themeColor: themeColors.dark, viewportFit: "cover" as const };

export default async function LivePage() {
  await requireOpen();
  const totals = await readLiveTotals();
  // Without the numbers there is nothing to show here; the map says the same in another way.
  if (!totals) redirect("/mapa");
  return <LiveScreen first={totals} homeHref={homePath} />;
}
