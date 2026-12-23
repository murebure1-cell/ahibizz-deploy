import { redirect } from "next/navigation";
import { adminSectionPath } from "../../../lib/admin-navigation";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";

/** Everything a visitor reads is edited from one place, "Sadržaj" in the administration. */
export default async function ContentHome() {
  await requireOpen();
  redirect(adminSectionPath("content"));
}
