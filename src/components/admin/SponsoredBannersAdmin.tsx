import { adminSectionPath } from "../../lib/admin-navigation";
import { bosnianDateTime } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { countryLabel } from "../../lib/people";
import { reachNames } from "../../lib/sponsored";
import { getLocale, getTranslator } from "../../server/i18n";
import type { PendingBanner } from "../../server/promotions/sponsored";
import { rowStyles, ScreenBar } from "../ui/Rows";
import styles from "./home-banner-admin.module.css";
import own from "./sponsored-admin.module.css";

type Action = (form: FormData) => Promise<void>;
const notices: Record<string, { text: string; bad: boolean }> = {
  odobreno: { text: msg("Baner je odobren i stoji na početnoj."), bad: false },
  odbijeno: { text: msg("Baner je odbijen. Krediti su vraćeni vlasniku."), bad: false },
  zauzeto: { text: msg("To mjesto je trenutno zauzeto. Pokušaj kasnije."), bad: true },
  provjeri: { text: msg("Odluka nije sačuvana. Pokušaj ponovo."), bad: true },
};

/**
 * "Sponzorisani baneri": the pictures owners sent with a banner bought with Ahi credits. Each is
 * approved (it stands from now for the days paid) or rejected (credits back to the owner).
 */
export async function SponsoredBannersAdmin({
  data,
  notice,
  approve,
  reject,
}: {
  data: { operatorId: string; banners: PendingBanner[] } | null;
  notice: string | null;
  approve: Action;
  reject: Action;
}) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const shown = notice ? notices[notice] : undefined;
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Sponzorisani baneri")}
        backHref={adminSectionPath("memberships")}
        backLabel={t("Članarine i brojke")}
      />
      {!data ? (
        <p className={styles.notice} data-bad="" role="alert">
          {t(
            "Administracija trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.",
          )}
        </p>
      ) : (
        <>
          <p className={rowStyles.lead}>
            {t(
              "Baner plaćen Ahi kreditima stoji na početnoj tek kad ga odobriš. Odbijen baner vraća kredite vlasniku.",
            )}
          </p>
          {shown && (
            <p
              className={styles.notice}
              data-bad={shown.bad ? "" : undefined}
              role={shown.bad ? "alert" : "status"}
            >
              {t(shown.text)}
            </p>
          )}
          {data.banners.length === 0 ? (
            <p className={rowStyles.lead}>{t("Nijedan baner ne čeka odobrenje.")}</p>
          ) : (
            /* As drawn on "Računar": the banners as cards, picture first, the decision under it. */
            <ul className={own.grid} aria-label={t("Čekaju odobrenje")}>
              {data.banners.map((banner) => (
                <li key={banner.id} className={own.card}>
                  {/* biome-ignore lint/performance/noImgElement: the administration's own preview, never cached. */}
                  <img
                    src={`/api/sponzorisano/${banner.id}/slika?pregled=1`}
                    alt=""
                    width={banner.width}
                    height={banner.height}
                    className={own.preview}
                  />
                  <div className={own.head}>
                    <span className={own.text}>
                      <strong dir="auto">{banner.businessTitle}</strong>
                      <small dir="auto">
                        {t("{count} dana", { count: banner.days })} ·{" "}
                        {t("{count} kredita", { count: banner.credits })} · {banner.ownerName} ·{" "}
                        {banner.reach === "city"
                          ? banner.city
                          : banner.reach === "country"
                            ? countryLabel(banner.countryCode, locale)
                            : t(reachNames.world)}{" "}
                        · {bosnianDateTime(banner.createdAt)}
                      </small>
                    </span>
                    <span className={own.chip}>{t("Sponzorisano")}</span>
                  </div>
                  <div className={own.actions}>
                    <form action={reject}>
                      <input type="hidden" name="operator" value={data.operatorId} />
                      <input type="hidden" name="id" value={banner.id} />
                      <button className={`button ${own.reject}`} type="submit">
                        {t("Odbij i vrati kredite")}
                      </button>
                    </form>
                    <form action={approve}>
                      <input type="hidden" name="operator" value={data.operatorId} />
                      <input type="hidden" name="id" value={banner.id} />
                      <button className="button button-primary" type="submit">
                        {t("Odobri")}
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
