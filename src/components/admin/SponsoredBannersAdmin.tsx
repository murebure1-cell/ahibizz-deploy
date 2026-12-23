import Link from "next/link";
import { adminBusinessPath } from "../../lib/admin-navigation";
import { groupDigits } from "../../lib/admin-overview";
import { bosnianDateTime } from "../../lib/display-date";
import { countryLabel } from "../../lib/people";
import { reachNames } from "../../lib/sponsored";
import type { ActivePlace } from "../../server/admin/places";
import type { PendingBanner } from "../../server/promotions/sponsored";
import { PanelList, PanelSection, panel } from "../ui/Panel";
import { AdminScreen, AdminUnavailable } from "./AdminScreen";
import { PaidPlaces } from "./PaidPlaces";
import styles from "./sponsored-admin.module.css";

type Action = (form: FormData) => Promise<void>;
const notices: Record<string, { text: string; bad?: true }> = {
  odobreno: { text: "Baner je odobren i stoji na početnoj." },
  odbijeno: { text: "Baner je odbijen. Krediti su vraćeni." },
  zauzeto: { text: "To mjesto je trenutno zauzeto. Pokušaj kasnije.", bad: true },
  provjeri: { text: "Odluka nije sačuvana. Pokušaj ponovo.", bad: true },
};

function reach(banner: PendingBanner) {
  if (banner.reach === "city") return banner.city;
  return banner.reach === "country" ? countryLabel(banner.countryCode) : reachNames.world;
}

/**
 * "Plaćena mjesta": the pictures sent with a banner bought with Ahi credits, each approved (it
 * stands from now for the days paid) or rejected (the credits go back), then every place that
 * stands now.
 */
export function SponsoredBannersAdmin({
  data,
  notice,
  approve,
  reject,
}: {
  data: { operatorId: string; banners: PendingBanner[]; places: ActivePlace[] } | null;
  notice: string | null;
  approve: Action;
  reject: Action;
}) {
  if (!data) return <AdminUnavailable />;
  const shown = notice && Object.hasOwn(notices, notice) ? notices[notice] : undefined;
  return (
    <AdminScreen>
      {shown && (
        <p className={shown.bad ? panel.error : panel.done} role={shown.bad ? "alert" : "status"}>
          {shown.text}
        </p>
      )}
      <PanelSection title="Čekaju odobrenje" count={data.banners.length}>
        {data.banners.length > 0 ? (
          <ul className={styles.cards}>
            {data.banners.map((banner) => (
              <li key={banner.id} className={panel.card}>
                {/* biome-ignore lint/performance/noImgElement: the administration's own preview, never cached. */}
                <img
                  src={`/api/sponzorisano/${banner.id}/slika?pregled=1`}
                  alt="Slika banera"
                  width={banner.width}
                  height={banner.height}
                  className={styles.preview}
                />
                <div className={panel.two}>
                  <h3 className={styles.name}>
                    <Link
                      href={adminBusinessPath(banner.businessId)}
                      prefetch={false}
                      className={panel.inline}
                    >
                      <bdi>{banner.businessTitle}</bdi>
                    </Link>
                  </h3>
                  <span>
                    <bdi>{banner.ownerName}</bdi> · poslano {bosnianDateTime(banner.createdAt)}
                  </span>
                </div>
                <p className={styles.terms}>
                  {banner.days} dana · {reach(banner)} · {groupDigits(banner.credits)} kredita
                </p>
                <div className={styles.acts}>
                  <form action={approve}>
                    <input type="hidden" name="operator" value={data.operatorId} />
                    <input type="hidden" name="id" value={banner.id} />
                    <button className={panel.main} type="submit">
                      Odobri
                      <span className={panel.srOnly}>: {banner.businessTitle}</span>
                    </button>
                  </form>
                  <form action={reject}>
                    <input type="hidden" name="operator" value={data.operatorId} />
                    <input type="hidden" name="id" value={banner.id} />
                    <button className={panel.danger} type="submit">
                      Odbij i vrati kredite
                      <span className={panel.srOnly}>: {banner.businessTitle}</span>
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <PanelList>
            <p className={panel.empty}>
              Nijedan baner ne čeka. Baner plaćen kreditima stoji na početnoj tek kad ga odobriš.
            </p>
          </PanelList>
        )}
      </PanelSection>
      <PaidPlaces accountId={data.operatorId} places={data.places} />
    </AdminScreen>
  );
}
