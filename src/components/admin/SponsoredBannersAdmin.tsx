import { bosnianDateTime } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { getTranslator } from "../../server/i18n";
import type { PendingBanner } from "../../server/promotions/sponsored";
import { AdminScreen, Empty, Note, State } from "./AdminKit";
import look from "./articles.module.css";
import { HomePreviewLink } from "./HomeFeaturedAdmin";
import kit from "./kit.module.css";
import own from "./sponsored-admin.module.css";

type Action = (form: FormData) => Promise<void>;
const notices: Record<string, { text: string; bad: boolean }> = {
  odobreno: { text: msg("Baner je odobren i stoji na početnoj."), bad: false },
  odbijeno: { text: msg("Baner je odbijen. Krediti su vraćeni vlasniku."), bad: false },
  zauzeto: { text: msg("Mjesto u tom gradu je trenutno zauzeto. Pokušaj kasnije."), bad: true },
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
  const t = await getTranslator();
  const shown = notice ? notices[notice] : undefined;
  return (
    <AdminScreen
      title={t("Sponzorisani baneri")}
      backHref="/administracija"
      backLabel={t("Nazad")}
      actions={<HomePreviewLink />}
    >
      {!data ? (
        <Note tone="error" icon="warning" role="alert">
          {t("Administracija trenutno nije dostupna.")}
        </Note>
      ) : (
        <>
          <Note>
            {t(
              "Baner plaćen Ahi kreditima stoji na početnoj tek kad ga odobriš. Odbijen baner vraća kredite vlasniku.",
            )}{" "}
            {t("Sponzorisano nikad ne donosi oznaku provjere ni Halal oznaku.")}
          </Note>
          {shown && (
            <div className={own.gap}>
              <Note
                tone={shown.bad ? "error" : "ok"}
                icon={shown.bad ? "warning" : "check"}
                role={shown.bad ? "alert" : "status"}
              >
                {t(shown.text)}
              </Note>
            </div>
          )}
          <section className={kit.section} aria-labelledby="sponzorisano-ceka">
            <div className={kit.sectionHead}>
              <div>
                <h2 id="sponzorisano-ceka">
                  {t("Čeka odobrenje")} · {data.banners.length}
                </h2>
                <p>
                  {t("Odobren baner stoji na početnoj od sada, onoliko dana koliko je plaćeno.")}
                </p>
              </div>
            </div>
            {data.banners.length === 0 ? (
              <Empty
                icon="layers"
                title={t("Nijedan baner ne čeka odobrenje.")}
                text={t("Kad vlasnik kupi baner Ahi kreditima, pojavit će se ovdje.")}
              />
            ) : (
              <ul className={look.grid}>
                {data.banners.map((banner) => (
                  <li key={banner.id} className={own.item}>
                    <div className={own.cover}>
                      {/* biome-ignore lint/performance/noImgElement: the administration's own preview, never cached. */}
                      <img
                        src={`/api/sponzorisano/${banner.id}/slika?pregled=1`}
                        alt={t("Baner: {title}", { title: banner.businessTitle })}
                        width={banner.width}
                        height={banner.height}
                      />
                      <span className={look.state}>
                        <State tone="wait">{t("Čeka odobrenje")}</State>
                      </span>
                    </div>
                    <strong dir="auto">{banner.businessTitle}</strong>
                    <span className={look.meta} dir="auto">
                      {banner.ownerName} · {banner.city} · {bosnianDateTime(banner.createdAt)}
                    </span>
                    <span className={own.price}>
                      {t("{count} dana na početnoj, {credits} kredita", {
                        count: banner.days,
                        credits: banner.credits,
                      })}
                    </span>
                    <div className={own.actions}>
                      <form action={reject}>
                        <input type="hidden" name="operator" value={data.operatorId} />
                        <input type="hidden" name="id" value={banner.id} />
                        <button className="button button-small" type="submit">
                          {t("Odbij i vrati kredite")}
                        </button>
                      </form>
                      <form action={approve}>
                        <input type="hidden" name="operator" value={data.operatorId} />
                        <input type="hidden" name="id" value={banner.id} />
                        <button className="button button-primary button-small" type="submit">
                          {t("Odobri")}
                        </button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </AdminScreen>
  );
}
