import { headers } from "next/headers";
import { AppMenu, type MenuAccount } from "../../../components/menu/AppMenu";
import type { PackageId } from "../../../lib/packages";
import { getSupportConfig } from "../../../lib/support";
import { readAccountMarks } from "../../../server/account-kind";
import { getAccountService } from "../../../server/auth/accounts";
import { titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Meni");

export default async function MenuPage() {
  await requireOpen();
  let account: MenuAccount | null = null;
  let packageId: PackageId | null = null;
  try {
    const service = getAccountService();
    if (service) {
      const request = await headers();
      const profile = await service.read(request);
      // The founder mark and the administration account are details of the menu, read apart so
      // the menu still opens without them.
      const marks = await readAccountMarks(profile.id);
      account = {
        id: profile.id,
        name: profile.name,
        owner: profile.role === "owner",
        founder: marks.founder,
        administration: marks.administration,
      };
      // The package is a detail of the card; the menu still opens when it cannot be read.
      packageId = await service.overview(request).then(
        (overview) => overview.package,
        () => null,
      );
    }
  } catch {
    // A guest, or a session that cannot be read now, gets the menu without the account rows.
  }
  return (
    <AppMenu
      account={account}
      packageId={packageId}
      supportAvailable={getSupportConfig() !== null}
    />
  );
}
