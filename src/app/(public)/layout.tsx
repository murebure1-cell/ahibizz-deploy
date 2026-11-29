import type { ReactNode } from "react";
import { PublicFrame } from "../../components/design/PublicFrame";
import { requireOpen } from "../../server/opening-gate";

/**
 * The app's pages, in the app's frame. While the app is closed only the administration gets
 * past this layout; the pages that stay open to everyone stand in app/(otvoreno) for that
 * reason (see server/opening-gate.ts).
 */
export default async function PublicLayout({ children }: { children: ReactNode }) {
  await requireOpen();
  return <PublicFrame>{children}</PublicFrame>;
}
