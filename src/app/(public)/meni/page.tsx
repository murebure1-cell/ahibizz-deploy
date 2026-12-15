import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppMenu, type MenuAccount } from "../../../components/menu/AppMenu";
import { getSupportConfig } from "../../../lib/support";
import { getAccountService } from "../../../server/auth/accounts";
import { titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Meni");

/**
 * The menu is a guest's and the administration account's (docs/DEFINICIJA.md §8). A signed-in
 * member has everything on "Moj profil" and is sent there.
 */
export default async function MenuPage() {
  await requireOpen();
  let account: MenuAccount | null = null;
  let member = false;
  try {
    const service = getAccountService();
    if (service) {
      const { profile, kind } = await service.readNavigation(await headers());
      if (kind === "administration") account = { id: profile.id, name: profile.name };
      else member = true;
    }
  } catch {
    // A guest, or a session that cannot be read now, gets the guest's menu.
  }
  // Outside the try: redirect() throws to do its work.
  if (member) redirect("/nalog");
  return <AppMenu account={account} supportAvailable={getSupportConfig() !== null} />;
}
