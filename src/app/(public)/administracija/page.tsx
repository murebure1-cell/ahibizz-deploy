import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminDashboard } from "../../../components/admin/AdminDashboard";
import { adminSection, adminSectionPath } from "../../../lib/admin-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../server/auth/accounts";
import { billingConfiguration } from "../../../server/billing/config";
import { requireOpen } from "../../../server/opening-gate";
export const dynamic = "force-dynamic";
export const metadata = { title: "Administracija" };
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const query = await searchParams;
  const initialSection = adminSection(query.odjeljak);
  const loginPath = `/prijava?nastavi=${encodeURIComponent(adminSectionPath(initialSection))}`;
  let profile: SafeAccountProfile | undefined;
  try {
    const service = getAccountService();
    if (service) profile = await service.read(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(loginPath);
  }
  if (profile && profile.role !== "owner") redirect("/nalog");
  if (!profile)
    return (
      <main id="glavni-sadrzaj" className="container" style={{ paddingBlock: 70 }}>
        <h1>Administracija trenutno nije dostupna.</h1>
        <p style={{ marginBlock: 18 }}>Pokušaj ponovo kasnije.</p>
        <Link href={loginPath}>Na prijavu</Link>
      </main>
    );
  // On the trial app without Dodo settings the simulator pays, and the screens say so.
  const billing = billingConfiguration();
  return (
    <AdminDashboard
      initial={profile}
      initialSection={initialSection}
      billing={billing?.simulated ? "proba" : (billing?.mode ?? null)}
    />
  );
}
