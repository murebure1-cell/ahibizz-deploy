import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import screen from "../../../../components/account/screen.module.css";
import { MemberCardScreen } from "../../../../components/membership/MemberCardScreen";
import { memberCardTexts, memberProfileUrl } from "../../../../lib/member-card";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { readOwnMemberCard } from "../../../../server/member-card";
import { requireOpen } from "../../../../server/opening-gate";
import { siteOrigin } from "../../../../server/site-origin";

export const dynamic = "force-dynamic";
export const generateMetadata = titled(memberCardTexts.title, {
  robots: { index: false, follow: false },
});

/** "Moja članska kartica", opened from "Moj nalog". */
export default async function MemberCardPage() {
  await requireOpen();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent("/nalog/kartica")}`);
  const t = await getTranslator();
  const pool = getAuthDatabasePool();
  let card: Awaited<ReturnType<typeof readOwnMemberCard>> | undefined;
  try {
    card = pool ? await readOwnMemberCard(pool, session.user.id) : undefined;
  } catch {
    card = undefined;
  }
  if (!card)
    return (
      <main id="glavni-sadrzaj" className="container" style={{ paddingBlock: 70 }}>
        <h1>{t(card === null ? memberCardTexts.noCard : memberCardTexts.unavailable)}</h1>
        <p style={{ marginBlock: 18 }}>
          <Link href="/nalog">{t("Moj nalog")}</Link>
        </p>
      </main>
    );
  // The QR code and the shared link always name the public address, never the one this
  // request came in on (the app runs behind an ingress guard).
  const profileUrl = memberProfileUrl(siteOrigin() ?? "https://ahibizz.com", card.accountId);
  return (
    <main id="glavni-sadrzaj" className={screen.screen}>
      <MemberCardScreen card={card} profileUrl={profileUrl} />
    </main>
  );
}
