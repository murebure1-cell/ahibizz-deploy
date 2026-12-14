import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ModerationUnavailable } from "../../../../../components/moderation/ModerationUnavailable";
import { NewWarning } from "../../../../../components/moderation/NewWarning";
import { WarningBusinessPicker } from "../../../../../components/moderation/WarningBusinessPicker";
import { msg } from "../../../../../lib/i18n/translate";
import { moderationPaths, newWarningPath } from "../../../../../lib/moderation";
import { readEligibleNavigationRole } from "../../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../../server/auth/accounts";
import { titled } from "../../../../../server/i18n";
import { readAdministrationPage } from "../../../../../server/moderation/pages";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Nova opomena");

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/** One value of the address, or nothing; a repeated or malformed one is no page. */
function one(value: string | string[] | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !uuid.test(value)) notFound();
  return value.toLowerCase();
}

/**
 * Without a business (owner 2026-12-11, prototype v5): the administration first picks a published
 * business. The page asks for the administrator's account; the list asks the server again.
 */
async function PickBusiness() {
  const login = `/prijava?nastavi=${encodeURIComponent(moderationPaths.newWarning)}`;
  let profile: SafeAccountProfile | undefined;
  try {
    const service = getAccountService();
    if (service) profile = await service.read(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status)) redirect(login);
  }
  if (profile && readEligibleNavigationRole(profile) !== "owner") redirect("/nalog");
  if (!profile)
    return (
      <ModerationUnavailable
        title={msg("Nova opomena")}
        backHref={moderationPaths.queue}
        missing={msg("Ove djelatnosti nema.")}
        status={503}
      />
    );
  return <WarningBusinessPicker key={profile.id} operatorId={profile.id} />;
}

/**
 * Screens 2 and 3: a warning to one business, after an inspector's finding (`inspekcija`), after
 * a report (`prijava`), or given by the administration alone.
 */
export default async function NewWarningPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const query = await searchParams;
  const business = one(query.djelatnost);
  if (!business) {
    // A finding or a report always names its business; only a bare address picks one.
    if (query.inspekcija !== undefined || query.prijava !== undefined) notFound();
    return <PickBusiness />;
  }
  const inspection = one(query.inspekcija);
  const report = inspection ? undefined : one(query.prijava);
  const read = await readAdministrationPage(
    newWarningPath(business, { inspection, report }),
    ({ admin }, headers) => admin.warningDraft(headers, { business, inspection, report }),
  );
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Nova opomena")}
        backHref={moderationPaths.queue}
        missing={msg("Ove djelatnosti nema.")}
        status={read.status}
      />
    );
  return <NewWarning draft={read.value} />;
}
