import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { LandingPage } from "../../../components/landing/LandingPage";
import { getAccountService } from "../../../server/auth/accounts";
import { showLandingDraft } from "../../../server/landing-content";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pregled naslovne", robots: { index: false, follow: false } };

/**
 * The owner's draft of the landing page, drawn exactly as "/" draws it, inside the landing
 * editor's frame (next.config.ts lets only this address be framed, by AhiBizz itself). Anyone
 * but the administration gets "not found".
 */
export default async function LandingDraftPreview() {
  await requireOpen();
  const service = getAccountService();
  const profile = service ? await service.read(await headers()).catch(() => null) : null;
  if (profile?.role !== "owner" || profile.approval !== "approved") notFound();
  showLandingDraft();
  return <LandingPage />;
}
