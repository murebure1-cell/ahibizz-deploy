import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  InvestorApplicationDetail,
  investorNotice,
} from "../../../../../components/admin/InvestorApplications";
import {
  type InvestorApplication,
  investmentPaths,
  investorDetailPath,
} from "../../../../../lib/investment";
import { AccountAccessError } from "../../../../../server/auth/accounts";
import { titled } from "../../../../../server/i18n";
import {
  boundToOperator,
  getInvestorApplications,
} from "../../../../../server/investment/applications";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Prijava investitora");

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
/** Back to the application named in the form, or to the list when the form names none. */
const back = (id: unknown) =>
  typeof id === "string" && uuid.test(id) ? investorDetailPath(id) : investmentPaths.admin;

async function save(form: FormData) {
  "use server";
  const id = form.get("id");
  try {
    const service = getInvestorApplications();
    if (!service) throw new AccountAccessError(503, "UNAVAILABLE");
    await service.update(boundToOperator(await headers(), form.get("operator")), id, {
      status: form.get("status"),
      note: form.get("note"),
    });
  } catch {
    redirect(`${back(id)}?poruka=provjeri`);
  }
  revalidatePath(investmentPaths.admin);
  redirect(`${back(id)}?poruka=sacuvano`);
}

async function remove(form: FormData) {
  "use server";
  const id = form.get("id");
  // The confirmation is the box on the page; without it nothing is deleted.
  if (form.get("confirm") !== "on") redirect(`${back(id)}?poruka=potvrdi`);
  try {
    const service = getInvestorApplications();
    if (!service) throw new AccountAccessError(503, "UNAVAILABLE");
    await service.remove(boundToOperator(await headers(), form.get("operator")), id);
  } catch {
    redirect(`${back(id)}?poruka=provjeri`);
  }
  revalidatePath(investmentPaths.admin);
  redirect(`${investmentPaths.admin}?poruka=obrisano`);
}

/** One investor's application, for the administration only (see the list beside it). */
export default async function InvestorApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ poruka?: string }>;
}) {
  await requireOpen();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  // An address that names no application at all is not a page; it is never "deleted".
  if (!uuid.test(id)) notFound();
  let found: { application: InvestorApplication | null; operatorId: string } | undefined;
  try {
    found = await getInvestorApplications()?.read(await headers(), id);
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(investmentPaths.admin)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
    // Anything else (the database, most likely) leaves `found` empty: said as unavailable.
  }
  return (
    <InvestorApplicationDetail
      application={found?.application ?? null}
      unavailable={!found}
      operatorId={found?.operatorId ?? ""}
      save={save}
      remove={remove}
      notice={investorNotice(query.poruka)}
    />
  );
}
