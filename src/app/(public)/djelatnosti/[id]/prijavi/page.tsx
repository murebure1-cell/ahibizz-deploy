import { notFound } from "next/navigation";
import { ReportBusiness } from "../../../../../components/moderation/ReportBusiness";
import { DirectoryAccessError, getPublicDirectoryService } from "../../../../../server/directory";
import { titled } from "../../../../../server/i18n";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Prijavi kršenje pravila");

const businessIdPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

/** A report that a public business breaks the AHI rules. Open to anyone, also a guest. */
export default async function ReportBusinessPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOpen();
  const { id } = await params;
  if (!businessIdPattern.test(id)) notFound();
  let title: string | null = null;
  try {
    title = (await getPublicDirectoryService()?.readPublic(id))?.title ?? null;
  } catch (error) {
    if (error instanceof DirectoryAccessError && error.status === 404) notFound();
    throw error;
  }
  if (!title) notFound();
  return <ReportBusiness key={id} businessId={id} title={title} />;
}
