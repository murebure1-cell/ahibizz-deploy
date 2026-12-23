import { redirect } from "next/navigation";
import { adminSectionPath } from "../../../lib/admin-navigation";
import { administrator } from "../../../server/administrator";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";

/** Everything a visitor reads is edited from one place, "Sadržaj" in the administration. */
export default async function ContentHome() {
  await requireOpen();
  const home = adminSectionPath("content");
  // Anyone else goes straight to signing in or to their own account.
  await administrator(home);
  redirect(home);
}
