import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminReels } from "../../../../components/admin/AdminReels";
import { AdminScreen, AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { panel } from "../../../../components/ui/Panel";
import { adminReelsPath, contentBack } from "../../../../lib/admin-navigation";
import { reelLifetimeHours } from "../../../../lib/reels";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { requireOpen } from "../../../../server/opening-gate";
import { manageReels } from "../../../../server/reels/service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reels" };

export default async function ReelModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ stranica?: string | string[] }>;
}) {
  await requireOpen();
  const { stranica } = await searchParams;
  const page =
    typeof stranica === "string" && /^[1-9]\d{0,2}$/.test(stranica) ? Number(stranica) : 1;
  const list = await manageReels(await headers(), true, (page - 1) * 30).catch((error: unknown) => {
    if (error instanceof AccountAccessError) {
      if (error.code === "OWNER_REQUIRED") redirect("/nalog");
      if ([401, 403].includes(error.status))
        redirect(`/prijava?nastavi=${encodeURIComponent(adminReelsPath)}`);
    }
    return null;
  });
  if (!list) return <AdminUnavailable title="Reels" back={contentBack} />;
  const more = list.hasMore && page < 999;
  return (
    <AdminScreen
      title="Reels"
      back={contentBack}
      lead={`Odobren reel vidi se ${reelLifetimeHours} sata, pa se snimak i naslovnica brišu.`}
    >
      <AdminReels
        key={list.accountId}
        accountId={list.accountId}
        reels={list.reels}
        live={list.live}
        whole={page === 1 && !list.hasMore}
      />
      {(page > 1 || more) && (
        <nav className={panel.pager} aria-label="Stranice reelova koji čekaju">
          <span>Strana {page}</span>
          <span>
            {page > 1 && (
              <Link
                href={page === 2 ? adminReelsPath : `${adminReelsPath}?stranica=${page - 1}`}
                className={panel.quiet}
              >
                Prethodna
              </Link>
            )}
            {more && (
              <Link href={`${adminReelsPath}?stranica=${page + 1}`} className={panel.quiet}>
                Sljedeća
              </Link>
            )}
          </span>
        </nav>
      )}
    </AdminScreen>
  );
}
