import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminScreen, Note } from "../../../../components/admin/AdminKit";
import { LandingEditor } from "../../../../components/landing-editor/LandingEditor";
import { landingEditorPath } from "../../../../lib/landing-editor";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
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
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Uređivač naslovne"), robots: { index: false, follow: false } };
}

/**
 * The landing editor (canvas "AhiBizz uređivač naslovne", 2026-12-08; drawn as prototype v5
 * "naslovna/uredivac" by the owner's answer of 2026-12-11), for the owner only.
 */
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
  const t = await getTranslator();
  return (
    <AdminScreen title={t("Uređivač naslovne")}>
      <Note tone="error" icon="warning" role="alert">
        {t("Uređivač naslovne trenutno nije dostupan.")}
      </Note>
    </AdminScreen>
  );
}
