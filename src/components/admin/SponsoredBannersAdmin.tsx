import Link from "next/link";
import type { ReactNode } from "react";
import { bosnianDateTime, localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { getLocale, getTranslator } from "../../server/i18n";
import type { DecidedBanner, PendingBanner } from "../../server/promotions/sponsored";
import type { SponsoredAdminList } from "../../server/promotions/sponsored-http";
import { Icon } from "../Icon";
import { AdminScreen, Empty, Note, State } from "./AdminKit";
import look from "./articles.module.css";
import { BannerStatePills } from "./BannerStatePills";
import { HomePreviewLink } from "./HomeFeaturedAdmin";
import kit from "./kit.module.css";
import own from "./sponsored-admin.module.css";
import { bannerListHref, bannerLists } from "./sponsored-lists";

type Action = (form: FormData) => Promise<void>;
const notices: Record<string, { text: string; bad: boolean }> = {
  odobreno: { text: msg("Baner je odobren i stoji na početnoj."), bad: false },
  odbijeno: { text: msg("Baner je odbijen. Krediti su vraćeni vlasniku."), bad: false },
  zauzeto: { text: msg("Mjesto u tom gradu je trenutno zauzeto. Pokušaj kasnije."), bad: true },
  provjeri: { text: msg("Odluka nije sačuvana. Pokušaj ponovo."), bad: true },
};

type Translate = Awaited<ReturnType<typeof getTranslator>>;

/** The picture as the visitor would see it, never cut; a rejected banner's picture is gone. */
function Cover({
  banner,
  t,
  children,
}: {
  banner: Pick<PendingBanner, "id" | "businessTitle"> & {
    width: number | null;
    height: number | null;
  };
  t: Translate;
  children: ReactNode;
}) {
  return (
    <div className={own.cover}>
      {banner.width !== null && banner.height !== null ? (
        // biome-ignore lint/performance/noImgElement: the administration's own preview, never cached.
        <img
          src={`/api/sponzorisano/${banner.id}/slika?pregled=1`}
          alt={t("Baner: {title}", { title: banner.businessTitle })}
          width={banner.width}
          height={banner.height}
        />
      ) : (
        <span className={own.gone}>
          <Icon name="camera" aria-hidden="true" />
          {t("Slika je obrisana kad je baner odbijen.")}
        </span>
      )}
      <span className={look.state}>{children}</span>
    </div>
  );
}

/**
 * "Sponzorisani baneri": the pictures owners sent with a banner bought with Ahi credits. Each is
 * approved (it stands from now for the days paid) or rejected (credits back to the owner). The
 * approved and the rejected ones have their own lists (owner, 2026-12-11), read only.
 */
export async function SponsoredBannersAdmin({
  data,
  notice,
  approve,
  reject,
}: {
  data: SponsoredAdminList | null;
  notice: string | null;
  approve: Action;
  reject: Action;
}) {
  const t = await getTranslator();
  const locale = await getLocale();
  const shown = notice ? notices[notice] : undefined;
  const listLabel = data ? t(bannerLists.find((item) => item.id === data.state)?.label ?? "") : "";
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
          <div className={`${kit.toolbar} ${own.pills}`}>
            <BannerStatePills value={data.state} counts={data.counts} />
          </div>
          <section aria-labelledby="sponzorisano-lista">
            <h2 id="sponzorisano-lista" className={kit.sr}>
              {listLabel}
            </h2>
            {data.state === "pending" && data.banners.length > 0 && (
              <p className={`${kit.quiet} ${own.lead}`}>
                {t("Odobren baner stoji na početnoj od sada, onoliko dana koliko je plaćeno.")}
              </p>
            )}
            {data.banners.length === 0 ? (
              data.state === "pending" ? (
                <Empty
                  icon="layers"
                  title={t("Nijedan baner ne čeka odobrenje.")}
                  text={t("Kad vlasnik kupi baner Ahi kreditima, pojavit će se ovdje.")}
                />
              ) : data.page > 0 ? (
                <Empty
                  icon="layers"
                  title={t("Na ovoj stranici nema banera.")}
                  action={
                    <Link className="button" href={bannerListHref(data.state)}>
                      {t("Na prvu stranicu")}
                    </Link>
                  }
                />
              ) : (
                <Empty
                  icon="layers"
                  title={t("Ovdje još nema banera.")}
                  text={t(
                    "Vlasnik djelatnosti plaća baner Ahi kreditima, a ti ga odobravaš prije prikaza.",
                  )}
                />
              )
            ) : data.state === "pending" ? (
              <ul className={look.grid}>
                {data.banners.map((banner) => (
                  <li key={banner.id} className={own.item}>
                    <Cover banner={banner} t={t}>
                      <State tone="wait">{t("Čeka odobrenje")}</State>
                    </Cover>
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
            ) : (
              <ul className={look.grid}>
                {data.banners.map((banner: DecidedBanner) => (
                  <li key={banner.id} className={own.item}>
                    <Cover banner={banner} t={t}>
                      {data.state === "approved" ? (
                        <State tone="ok">{t("Odobren")}</State>
                      ) : (
                        <State tone="error">{t("Odbijen, krediti vraćeni")}</State>
                      )}
                    </Cover>
                    <strong dir="auto">{banner.businessTitle}</strong>
                    <span className={look.meta} dir="auto">
                      {[
                        banner.ownerName,
                        banner.city,
                        bosnianDateTime(banner.approvedAt ?? banner.createdAt),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <span className={own.price}>
                      {t("{count} dana na početnoj, {credits} kredita", {
                        count: banner.days,
                        credits: banner.credits,
                      })}
                    </span>
                    {banner.showing && banner.endsAt && (
                      <span className={look.meta}>
                        {t("Na početnoj do {date}", { date: localDate(banner.endsAt, locale) })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {data.state !== "pending" && (data.page > 0 || data.hasMore) && (
              <nav className={kit.pager} aria-label={t("Stranice")}>
                {data.page > 0 && (
                  <Link className="button" href={bannerListHref(data.state, data.page - 1)}>
                    {t("Prethodna")}
                  </Link>
                )}
                {data.hasMore && (
                  <Link className="button" href={bannerListHref(data.state, data.page + 1)}>
                    {t("Sljedeća")}
                  </Link>
                )}
              </nav>
            )}
          </section>
        </>
      )}
    </AdminScreen>
  );
}
