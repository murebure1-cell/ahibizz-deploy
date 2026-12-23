import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountDashboard } from "../../../components/account/AccountDashboard";
import { accountReturnPath, accountSection } from "../../../lib/account-return";
import {
  businessInquiryPath,
  ownerCalendarPath,
  readBusinessInquiry,
  readCalendarTarget,
} from "../../../lib/business-today";
import { msg } from "../../../lib/i18n/translate";
import { type MessageTarget, messageLink, readMessageTarget } from "../../../lib/messaging";
import {
  AccountAccessError,
  type AccountNavigationProfile,
  getAccountService,
} from "../../../server/auth/accounts";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
export const dynamic = "force-dynamic";
/** The tab's title names the section on screen, as its large title does. */
const sectionTitles: Record<string, string> = {
  postavke: msg("Postavke"),
  poruke: msg("Poruke"),
  djelatnosti: msg("Moje djelatnosti"),
  termini: msg("Moji termini"),
  prijatelji: msg("Prijatelji"),
  sacuvani: msg("Sačuvano"),
  profil: msg("Uredi profil"),
};
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const section = (await searchParams).odjeljak;
  return titled((typeof section === "string" && sectionTitles[section]) || msg("Moj profil"))();
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const query = await searchParams;
  let messageTarget: MessageTarget | undefined,
    invalidMessageTarget = false;
  const params = new URLSearchParams();
  for (const [name, values] of Object.entries(query))
    for (const value of Array.isArray(values) ? values : values === undefined ? [] : [values])
      params.append(name, value);
  const calendar = readCalendarTarget(params),
    inquiry = readBusinessInquiry(params);
  if (query.odjeljak === "poruke" && !inquiry) {
    try {
      messageTarget = readMessageTarget(params) ?? undefined;
    } catch {
      invalidMessageTarget = true;
    }
  }
  const requestedPath = params.size ? `/nalog?${params}` : "/nalog";
  const closedPath = accountReturnPath(requestedPath);
  const continuation = invalidMessageTarget
    ? "/nalog"
    : closedPath !== "/nalog"
      ? closedPath
      : accountReturnPath(
          calendar
            ? ownerCalendarPath(calendar)
            : inquiry
              ? businessInquiryPath(inquiry)
              : messageTarget
                ? messageLink(messageTarget)
                : typeof query.odjeljak === "string"
                  ? `/nalog?odjeljak=${encodeURIComponent(query.odjeljak)}`
                  : "/nalog",
        );
  let account: AccountNavigationProfile | undefined;
  try {
    const service = getAccountService();
    if (service) account = await service.readNavigation(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(`/prijava?nastavi=${encodeURIComponent(continuation)}`);
  }
  if (!account)
    return (
      <main id="glavni-sadrzaj" className="container" style={{ paddingBlock: 70 }}>
        <h1>
          {t("Nalog trenutno nije dostupan. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </h1>
        <p style={{ marginBlock: 18 }}>{t("Pokušaj ponovo kasnije.")}</p>
        <Link href="/prijava">{t("Na prijavu")}</Link>
      </main>
    );
  const initialSection =
    Object.keys(query).length === 0 ? "overview" : accountSection(query.odjeljak);
  // The separate administration account sees only the administration (owner, 2026-12-03): of
  // its own account only the settings (password, sign-ins, language and look) stay here.
  const { profile, kind, inspector, business } = account;
  const administration = kind === "administration";
  if (administration && initialSection !== "settings") redirect("/administracija");
  return (
    <AccountDashboard
      key={profile.id}
      initial={profile}
      administration={administration}
      inspector={inspector && !administration}
      owner={business}
      messageTarget={messageTarget}
      invalidMessageTarget={invalidMessageTarget}
      initialSection={initialSection}
    />
  );
}
