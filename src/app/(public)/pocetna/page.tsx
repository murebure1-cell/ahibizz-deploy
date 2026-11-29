import { DirectoryHome } from "../../../components/home/DirectoryHome";
import { msg } from "../../../lib/i18n/translate";
import { titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Početna", {
  description: msg(
    "Pronađi djelatnosti u blizini, dogovori termin i poveži se s ljudima na AhiBizzu.",
  ),
});

/** The directory home at its own address, for everyone (see lib/front-page.ts). */
export default async function DirectoryHomePage({
  searchParams,
}: {
  searchParams: Promise<{ mjesto?: string | string[] }>;
}) {
  await requireOpen();
  return <DirectoryHome mjesto={(await searchParams).mjesto} />;
}
