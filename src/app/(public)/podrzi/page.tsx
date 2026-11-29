import { notFound } from "next/navigation";
import { SupportPage } from "../../../components/support/SupportPage";
import { getSupportConfig } from "../../../lib/support";
import { titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const generateMetadata = titled("Doniraj za razvoj AhiBizza");

export default async function SupportRoute() {
  await requireOpen();
  const config = getSupportConfig();
  if (!config) notFound();
  return <SupportPage config={config} />;
}
