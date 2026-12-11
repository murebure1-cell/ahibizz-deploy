import Link from "next/link";
import { bosnianDateTime } from "../../lib/display-date";
import {
  type HomeBannerAdmin,
  type HomeBannerField,
  type HomeBannerNotice,
  homeBannerDefaultCta,
  homeBannerFieldLabels,
  homeBannerLimits,
  homeBannerNotices,
  homeBannerPath,
  homeBannerState,
  homeBannerStates,
  sarajevoField,
} from "../../lib/home-banner";
import { getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import { AdminScreen, AdminTable, ErrorBox, Note, State, Who } from "./AdminKit";
import { HomePreviewLink } from "./HomeFeaturedAdmin";
import styles from "./home-banner-admin.module.css";
import kit from "./kit.module.css";

type Action = (form: FormData) => Promise<void>;

async function Notice({
  notice,
  fields,
}: {
  notice: HomeBannerNotice | null;
  fields: HomeBannerField[];
}) {
  if (!notice) return null;
  const t = await getTranslator();
  const { text, bad } = homeBannerNotices[notice];
  return (
    <div className={styles.gap}>
      <Note
        tone={bad ? "error" : "ok"}
        icon={bad ? "warning" : "check"}
        role={bad ? "alert" : "status"}
      >
        {t(text)}
        {fields.length > 0 &&
          ` ${fields.map((name) => t(homeBannerFieldLabels[name])).join(", ")}.`}
      </Note>
    </div>
  );
}

const editPath = (id: string) => `${homeBannerPath}?uredi=${id}`;

/**
 * "Reklamni baner": the administration sets the one banner of the home page. It is never
 * charged and names no price; it belongs to no package and grants no mark. The screen is built
 * from the list screens' own rows and the investors' form, as the pages beside it.
 */
export async function HomeBannerAdminScreen({
  data,
  editing,
  notice,
  fields,
  save,
  switchOff,
  remove,
}: {
  data: { operatorId: string; banners: HomeBannerAdmin[] } | null;
  /** The banner open for changes; null for a new one. */
  editing: HomeBannerAdmin | null;
  notice: HomeBannerNotice | null;
  fields: HomeBannerField[];
  save: Action;
  switchOff: Action;
  remove: Action;
}) {
  const t = await getTranslator();
  const now = Date.now();
  return (
    <AdminScreen
      title={t("Reklamni baner")}
      backHref={editing ? homeBannerPath : "/administracija"}
      backLabel={t("Nazad")}
      design="home-banner-admin"
      actions={editing ? undefined : <HomePreviewLink />}
    >
      {!data ? (
        <ErrorBox text={t("Administracija trenutno nije dostupna.")} />
      ) : (
        <>
          <div className={kit.toolbar}>
            <p className={kit.quiet}>
              {t(
                "Baner na početnoj postavlja samo administracija. Ne naplaćuje se i ne dolazi s članarinom.",
              )}
            </p>
            {!editing && (
              <div className={kit.toolbarEnd}>
                <a className="button button-ink" href="#novi-baner">
                  <Icon name="plus" />
                  {t("Dodaj baner")}
                </a>
              </div>
            )}
          </div>
          <Notice notice={notice} fields={fields} />
          {!editing && data.banners.length > 0 && (
            <AdminTable
              label={t("Baneri")}
              columns={[
                { label: t("Baner") },
                { label: t("Vodi na") },
                { label: t("Prikaz") },
                { label: t("Stanje") },
              ]}
              rows={data.banners.map((banner) => {
                const state = homeBannerStates[homeBannerState(banner, now)];
                return {
                  key: banner.id,
                  name: banner.title,
                  href: editPath(banner.id),
                  first: (
                    <Who
                      name={banner.title}
                      sub={banner.subtitle || undefined}
                      href={editPath(banner.id)}
                    />
                  ),
                  cells: [
                    [<bdi key="v">{banner.businessTitle ?? banner.url}</bdi>, t("Vodi na")],
                    [
                      <span key="p" className={kit.quiet}>
                        {bosnianDateTime(banner.startsAt)}
                        {banner.endsAt
                          ? ` – ${bosnianDateTime(banner.endsAt)}`
                          : ` – ${t("bez kraja")}`}
                      </span>,
                      t("Prikaz"),
                    ],
                    [
                      <State
                        key="s"
                        tone={
                          state.pill === "ok" ? "ok" : state.pill === "wait" ? "wait" : undefined
                        }
                      >
                        {t(state.label)}
                      </State>,
                      t("Stanje"),
                    ],
                  ],
                };
              })}
            />
          )}
          <BannerForm banner={editing} operatorId={data.operatorId} save={save} invalid={fields} />
          {editing && (
            <>
              {editing.active && (
                <form action={switchOff} className={styles.inline}>
                  <input type="hidden" name="operator" value={data.operatorId} />
                  <input type="hidden" name="id" value={editing.id} />
                  <button className="button" type="submit">
                    {t("Isključi baner")}
                  </button>
                </form>
              )}
              <details className={styles.remove}>
                <summary>{t("Obriši baner")}</summary>
                <p>{t("Brisanje je trajno: baner i slika nestaju i ne mogu se vratiti.")}</p>
                <form action={remove}>
                  <input type="hidden" name="operator" value={data.operatorId} />
                  <input type="hidden" name="id" value={editing.id} />
                  <label>
                    <input type="checkbox" name="confirm" required />
                    <span>{t("Potvrđujem trajno brisanje ovog banera.")}</span>
                  </label>
                  <button className={`button ${styles.danger}`} type="submit">
                    {t("Trajno obriši baner")}
                  </button>
                </form>
              </details>
              <p className={styles.link}>
                <Link className="text-link" href={homeBannerPath} prefetch={false}>
                  {t("Novi baner")}
                </Link>
              </p>
            </>
          )}
        </>
      )}
    </AdminScreen>
  );
}

async function BannerForm({
  banner,
  operatorId,
  save,
  invalid,
}: {
  banner: HomeBannerAdmin | null;
  operatorId: string;
  save: Action;
  invalid: HomeBannerField[];
}) {
  const t = await getTranslator();
  const bad = (name: HomeBannerField) => (invalid.includes(name) ? true : undefined);
  return (
    <form
      action={save}
      className={styles.form}
      encType="multipart/form-data"
      id={banner ? undefined : "novi-baner"}
    >
      <h2>{banner ? t("Izmjena banera") : t("Novi baner")}</h2>
      <input type="hidden" name="operator" value={operatorId} />
      {banner && <input type="hidden" name="id" value={banner.id} />}
      {banner && <input type="hidden" name="version" value={banner.version} />}

      <label htmlFor="banner-business">{t("Djelatnost")}</label>
      <input
        id="banner-business"
        name="business"
        dir="ltr"
        defaultValue={banner?.businessId ?? ""}
        aria-invalid={bad("target")}
        aria-describedby="banner-target-hint"
      />
      <label htmlFor="banner-url">{t("Ili link")}</label>
      <input
        id="banner-url"
        name="url"
        dir="ltr"
        maxLength={homeBannerLimits.url}
        defaultValue={banner?.url ?? ""}
        aria-invalid={bad("target")}
        aria-describedby="banner-target-hint"
      />
      <small id="banner-target-hint">
        {t(
          "Zalijepi link profila djelatnosti ili njen ID. Bez djelatnosti upiši link: stranicu AhiBizza (/mapa) ili https adresu.",
        )}
      </small>

      <label htmlFor="banner-title">{t("Naslov")}</label>
      <input
        id="banner-title"
        name="title"
        dir="auto"
        required
        minLength={homeBannerLimits.title.min}
        maxLength={homeBannerLimits.title.max}
        defaultValue={banner?.title ?? ""}
        aria-invalid={bad("title")}
      />
      <label htmlFor="banner-subtitle">{t("Podnaslov")}</label>
      <input
        id="banner-subtitle"
        name="subtitle"
        dir="auto"
        maxLength={homeBannerLimits.subtitle}
        defaultValue={banner?.subtitle ?? ""}
        aria-invalid={bad("subtitle")}
      />
      <label htmlFor="banner-cta">{t("Tekst dugmeta")}</label>
      <input
        id="banner-cta"
        name="ctaLabel"
        dir="auto"
        maxLength={homeBannerLimits.cta.max}
        defaultValue={banner?.ctaLabel ?? homeBannerDefaultCta}
        aria-invalid={bad("ctaLabel")}
      />

      <div className={styles.pair}>
        <div>
          <label htmlFor="banner-start">{t("Početak")}</label>
          <input
            id="banner-start"
            name="startsAt"
            type="datetime-local"
            required
            defaultValue={sarajevoField(banner?.startsAt ?? new Date())}
            aria-invalid={bad("startsAt")}
          />
        </div>
        <div>
          <label htmlFor="banner-end">{t("Kraj")}</label>
          <input
            id="banner-end"
            name="endsAt"
            type="datetime-local"
            defaultValue={banner?.endsAt ? sarajevoField(banner.endsAt) : ""}
            aria-invalid={bad("endsAt")}
            aria-describedby="banner-time-hint"
          />
        </div>
      </div>
      <small id="banner-time-hint">
        {t("Vrijeme u Sarajevu. Bez kraja baner stoji dok ga ne isključiš.")}
      </small>

      <label htmlFor="banner-position">{t("Redoslijed")}</label>
      <input
        id="banner-position"
        name="position"
        type="number"
        inputMode="numeric"
        min={0}
        max={homeBannerLimits.position}
        defaultValue={banner?.position ?? 0}
        aria-invalid={bad("position")}
        aria-describedby="banner-position-hint"
      />
      <small id="banner-position-hint">
        {t("Kad ih stoji više, na početnoj je onaj s manjim brojem.")}
      </small>

      <label htmlFor="banner-image">{t("Slika")}</label>
      {banner?.image && (
        // The administration's own preview: the route gives it only to the administration.
        // biome-ignore lint/performance/noImgElement: a private preview, never optimized or cached.
        <img
          className={styles.preview}
          src={`/api/home-banner/${banner.id}/image?pregled=1&v=${banner.image.version}`}
          alt=""
          width={banner.image.width}
          height={banner.image.height}
        />
      )}
      <input
        id="banner-image"
        name="image"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-describedby="banner-image-hint"
      />
      <small id="banner-image-hint">{t("JPG, PNG ili WebP, do 900 KB. Široka slika.")}</small>
      {banner?.image && (
        <label className={styles.check}>
          <input type="checkbox" name="dropImage" />
          <span>{t("Ukloni sliku")}</span>
        </label>
      )}

      <label className={styles.check}>
        <input type="checkbox" name="active" defaultChecked={banner?.active ?? true} />
        <span>{t("Uključen")}</span>
      </label>
      <button className="button button-primary" type="submit">
        {t("Sačuvaj")}
      </button>
    </form>
  );
}
