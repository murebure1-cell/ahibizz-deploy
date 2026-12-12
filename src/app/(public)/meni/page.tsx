import { headers } from "next/headers";
import { AppMenu, type MenuAccount } from "../../../components/menu/AppMenu";
import type { MenuFacts } from "../../../components/menu/HostMenu";
import type { PackageId } from "../../../lib/packages";
import { getSupportConfig } from "../../../lib/support";
import { getAccountService } from "../../../server/auth/accounts";
import { titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Meni");

export default async function MenuPage({
  searchParams,
}: {
  searchParams: Promise<{ nacin?: string | string[] }>;
}) {
  await requireOpen();
  // The business owner's Meni tab: the same screen in that mode (docs/DEFINICIJA.md, part 8).
  const { nacin } = await searchParams;
  let account: MenuAccount | null = null;
  let packageId: PackageId | null = null;
  let facts: MenuFacts | null = null;
  try {
    const service = getAccountService();
    if (service) {
      const request = await headers();
      const { profile, kind, founder, inspector } = await service.readNavigation(request);
      account = {
        id: profile.id,
        name: profile.name,
        owner: profile.role === "owner",
        founder,
        inspector,
        administration: kind === "administration",
      };
      // The package is a detail of the card; the menu still opens when it cannot be read.
      // The owner's Meni also shows the membership's businesses and the credit balance.
      if (kind === "personal")
        packageId = await service.overview(request).then(
          (overview) => {
            facts = {
              joinedAt: overview.joinedAt,
              businesses: overview.businesses,
              businessLimit: overview.businessLimit,
              ...(overview.billing ? { billing: overview.billing } : {}),
              ...(overview.sponsored ? { sponsored: overview.sponsored } : {}),
              ...(overview.credits !== undefined ? { credits: overview.credits } : {}),
            };
            return overview.package;
          },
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
      facts={facts}
      supportAvailable={getSupportConfig() !== null}
      host={nacin === "vlasnik" && account !== null && !account.administration}
    />
  );
}
