import { headers } from "next/headers";
import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { VisualDesigner } from "../../../../components/design/VisualDesigner";
import { contentBack, contentPaths } from "../../../../lib/admin-navigation";
import { administrator, sendAway } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";
import { logUnavailable } from "../../../../server/system-log";
import { getVisualDesignStore } from "../../../../server/visual-design-store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Početna u aplikaciji" };

/** The editor of the app's home and of its look, in the manner of "Urednik" (2026-12-23). */
export default async function DesignPage() {
  await requireOpen();
  const profile = await administrator(contentPaths.design);
  const read =
    profile &&
    (await getVisualDesignStore()
      ?.read(await headers())
      .catch((error) => {
        sendAway(error, contentPaths.design);
        logUnavailable("App home editor", error);
      }));
  if (!read) return <AdminUnavailable title="Početna u aplikaciji" back={contentBack} />;
  return <VisualDesigner actor={read.actor} initial={read.state} />;
}
