import type { ReactNode } from "react";
import { requireOpen } from "../../server/opening-gate";

/** The full-screen viewers are pages of the app: closed with it (see server/opening-gate.ts). */
export default async function ViewerLayout({ children }: { children: ReactNode }) {
  await requireOpen();
  return children;
}
