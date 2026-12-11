import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminScreen, Note } from "../../../../components/admin/AdminKit";
import kit from "../../../../components/admin/kit.module.css";
import { ReelManager } from "../../../../components/reels/ReelManager";
import { reelLifetimeHours } from "../../../../lib/reels";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { manageReels } from "../../../../server/reels/service";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Pregled reelova");

/**
 * Reels (prototype v5 "korisnici/reels"): the administration's view of every reel. The list and its
 * actions are ReelManager's; this page gives it the admin screen, the lifetime note and the pager.
 */
export default async function ReelModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ stranica?: string | string[] }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const { stranica } = await searchParams;
  const page =
    typeof stranica === "string" && /^[1-9]\d{0,2}$/.test(stranica) ? Number(stranica) : 1;
  const list = await manageReels(await headers(), true, (page - 1) * 30).catch((error: unknown) => {
    if (error instanceof AccountAccessError) {
      if (error.code === "OWNER_REQUIRED") redirect("/nalog");
      if ([401, 403].includes(error.status)) redirect("/prijava?nastavi=%2Fadministracija%2Freels");
    }
    return null;
  });
  return (
    <AdminScreen title={t("Pregled reelova")} backHref="/administracija" backLabel={t("Nazad")}>
      <div className={kit.toolbar}>
        <span />
        <p className={kit.quiet}>
          {t("Reel je vidljiv {count} sata od objave.", { count: reelLifetimeHours })}
        </p>
      </div>
      {list ? (
        <ReelManager
          key={list.accountId}
          accountId={list.accountId}
          businesses={[]}
          reels={list.reels}
          live={list.live}
          admin
        />
      ) : (
        <Note tone="error" icon="warning" role="alert">
          {t("Pregled reelova trenutno nije dostupan.")}
        </Note>
      )}
      {(page > 1 || (list?.hasMore && page < 999)) && (
        <nav className={kit.pager} aria-label={t("Stranice za pregled reelova")}>
          {page > 1 && (
            <Link
              className="button button-small"
              href={`/administracija/reels?stranica=${page - 1}`}
            >
              {t("Prethodna")}
            </Link>
          )}
          {list?.hasMore && page < 999 && (
            <Link
              className="button button-small"
              href={`/administracija/reels?stranica=${page + 1}`}
            >
              {t("Sljedeća")}
            </Link>
          )}
        </nav>
      )}
    </AdminScreen>
  );
}
