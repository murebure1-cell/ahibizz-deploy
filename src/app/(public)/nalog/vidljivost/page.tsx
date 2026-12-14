import { redirect } from "next/navigation";
import { accountShortcuts } from "../../../../lib/account-shortcuts";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";

/**
 * Vidljivost profila now stands on Privatnost itself, as drawn in the fifth version; old links
 * (the member card, the people search) lead there. The account page asks for sign-in itself.
 */
export default async function Page() {
  await requireOpen();
  redirect(`${accountShortcuts.settings}&prikaz=privatnost`);
}
