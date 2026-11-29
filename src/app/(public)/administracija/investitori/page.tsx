import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  InvestorApplicationList,
  investorNotice,
} from "../../../../components/admin/InvestorApplications";
import type { InvestorSearchState } from "../../../../components/admin/InvestorSearch";
import { investmentPaths, investorStatus } from "../../../../lib/investment";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { titled } from "../../../../server/i18n";
import {
  boundToOperator,
  getInvestorApplications,
  type InvestorListPage,
} from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Prijave investitora");

/**
 * The applications sent from one e-mail address, for the search on the list. The address comes
 * in the form's body and the answer goes back to the page; neither stands in an address. The
 * service asks for the administrator again, bound to the one who saw the page.
 */
async function find(_previous: InvestorSearchState, form: FormData): Promise<InvestorSearchState> {
  "use server";
  try {
    const service = getInvestorApplications();
    if (!service) return { results: null, error: "unavailable" };
    const found = await service.find(
      boundToOperator(await headers(), form.get("operator")),
      form.get("email"),
    );
    return {
      results: found.map(({ id, name, status, createdAt }) => ({ id, name, status, createdAt })),
      error: "",
    };
  } catch (error) {
    const invalid = error instanceof AccountAccessError && error.status === 400;
    return { results: null, error: invalid ? "invalid" : "unavailable" };
  }
}

/**
 * Investors' applications, for the administration only: the service asks for the
 * administrator's account, as the other queues do; the address grants nothing.
 */
export default async function InvestorApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ stanje?: string; strana?: string; poruka?: string }>;
}) {
  await requireOpen();
  const params = await searchParams;
  const status = investorStatus(params.stanje) ?? "new";
  const page = /^\d{1,4}$/.test(params.strana ?? "") ? Math.max(1, Number(params.strana)) : 1;
  let data: InvestorListPage | null = null;
  try {
    data = (await getInvestorApplications()?.list(await headers(), status, page - 1)) ?? null;
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(investmentPaths.admin)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
  }
  return (
    <InvestorApplicationList
      status={status}
      page={page}
      data={data}
      find={find}
      notice={investorNotice(params.poruka)}
    />
  );
}
