import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RequestScreen } from "../../../components/support/RequestScreen";
import { reportHelpPath } from "../../../lib/help-center";
import { supportScreenTitle, supportTarget } from "../../../lib/support-requests";
import { getTranslator } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

type Params = { vrsta?: string | string[]; oznaka?: string | string[] };

// The browser title matches the heading: an appeal for a warning, "Prijavi Reel" for a Reel, a
// report otherwise (also for an invalid reference, which the page answers with 404).
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Params>;
}): Promise<Metadata> {
  const t = await getTranslator();
  const { vrsta, oznaka } = await searchParams;
  const target = supportTarget(vrsta, oznaka);
  return { title: t(supportScreenTitle(target?.subject ?? "business")) };
}
export default async function ReportPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireOpen();
  const params = await searchParams;
  if (params.vrsta === undefined && params.oznaka === undefined) redirect(reportHelpPath);
  const target = supportTarget(params.vrsta, params.oznaka);
  if (!target || target.subject === "deletion" || target.subject === "help") notFound();
  return <RequestScreen target={target} />;
}
