import { headers } from "next/headers";
import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { LandingEditor } from "../../../../components/landing-editor/LandingEditor";
import { contentBack } from "../../../../lib/admin-navigation";
import { landingEditorPath } from "../../../../lib/landing-editor";
import { administrator, sendAway } from "../../../../server/administrator";
import { contentTextOverrides } from "../../../../server/content-texts";
import {
  landingEditableImages,
  landingEditableTexts,
  landingSectionImages,
  landingSectionTexts,
  translateLandingText,
} from "../../../../server/landing-content";
import { getLandingEditorStore } from "../../../../server/landing-editor-store";
import { requireOpen } from "../../../../server/opening-gate";
import { logUnavailable } from "../../../../server/system-log";

export const dynamic = "force-dynamic";
export const metadata = { title: "Web stranica", robots: { index: false, follow: false } };

/** The editor of the landing page (drawing "Urednik", 2026-12-23), for the owner only. */
export default async function LandingEditorPage() {
  await requireOpen();
  const profile = await administrator(landingEditorPath);
  const service = getLandingEditorStore({
    allowedTexts: landingEditableTexts,
    allowedImages: landingEditableImages,
    translate: translateLandingText,
  });
  const read =
    profile &&
    (await service?.read(await headers()).catch((error) => {
      sendAway(error, landingEditorPath);
      logUnavailable("Landing editor", error);
    }));
  if (!read) return <AdminUnavailable title="Web stranica" back={contentBack} />;
  return (
    <LandingEditor
      actor={read.actor}
      initial={read.state}
      words={await contentTextOverrides("bs")}
      sectionTexts={landingSectionTexts}
      sectionImages={landingSectionImages}
    />
  );
}
