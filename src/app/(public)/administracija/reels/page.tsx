import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ReelManager } from "../../../../components/reels/ReelManager";
import styles from "../../../../components/reels/reels.module.css";
import { ScreenBar } from "../../../../components/ui/Rows";
import { adminSectionPath } from "../../../../lib/admin-navigation";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { manageReels } from "../../../../server/reels/service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pregled reelova" };

export default async function ReelModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ stranica?: string | string[] }>;
}) {
  await requireOpen();
  const [{ stranica }, t] = await Promise.all([searchParams, getTranslator()]);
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
    <main id="glavni-sadrzaj" className={styles.page}>
      <ScreenBar
        title="Pregled reelova"
        backHref={adminSectionPath("content")}
        backLabel={t("Sadržaj")}
      />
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
        <p className={styles.empty}>Pregled reelova trenutno nije dostupan.</p>
      )}
      {(page > 1 || (list?.hasMore && page < 999)) && (
        <nav className={styles.pagination} aria-label="Stranice za pregled reelova">
          {page > 1 && <Link href={`/administracija/reels?stranica=${page - 1}`}>Prethodna</Link>}
          {list?.hasMore && page < 999 && (
            <Link href={`/administracija/reels?stranica=${page + 1}`}>Sljedeća</Link>
          )}
        </nav>
      )}
    </main>
  );
}
