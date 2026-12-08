import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LandingEditor } from "../../../../components/landing-editor/LandingEditor";
import { landingEditorPath } from "../../../../lib/landing-editor";
import { AccountAccessError } from "../../../../server/auth/accounts";
import {
  landingEditableImages,
  landingEditableTexts,
  landingSectionImages,
  landingSectionTexts,
  translateLandingText,
} from "../../../../server/landing-content";
import { getLandingEditorStore } from "../../../../server/landing-editor-store";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Uređivač naslovne", robots: { index: false, follow: false } };

/** The landing editor (canvas "AhiBizz uređivač naslovne", 2026-12-08), for the owner only. */
export default async function LandingEditorPage() {
  await requireOpen();
  const service = getLandingEditorStore({
    allowedTexts: landingEditableTexts,
    allowedImages: landingEditableImages,
    translate: translateLandingText,
  });
  try {
    if (service) {
      const { actor, state } = await service.read(await headers());
      return (
        <LandingEditor
          actor={actor}
          initial={state}
          sectionTexts={landingSectionTexts}
          sectionImages={landingSectionImages}
        />
      );
    }
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(landingEditorPath)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
  }
  return (
    <main className="container" id="glavni-sadrzaj">
      <h1>Uređivač naslovne trenutno nije dostupan.</h1>
      <Link href="/administracija">Administracija</Link>
    </main>
  );
}
