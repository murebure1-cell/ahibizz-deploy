import { contentBack, sponsoredBannersPath } from "../../lib/admin-navigation";
import { bosnianDateTime } from "../../lib/display-date";
import {
  type HomeBannerAdmin,
  type HomeBannerField,
  type HomeBannerNotice,
  type HomeBannerState,
  homeBannerDefaultCta,
  homeBannerFieldLabels,
  homeBannerLimits,
  homeBannerNotices,
  homeBannerPath,
  homeBannerState,
  homeBannerStates,
  sarajevoField,
} from "../../lib/home-banner";
import { PanelFact, PanelGroup, PanelItem, PanelLight, PanelList, panel } from "../ui/Panel";
import { AdminScreen, AdminUnavailable } from "./AdminScreen";
import styles from "./content-admin.module.css";

type Action = (form: FormData) => Promise<void>;

function Notice({
  notice,
  fields,
}: {
  notice: HomeBannerNotice | null;
  fields: HomeBannerField[];
}) {
  if (!notice) return null;
  const { text, bad } = homeBannerNotices[notice];
  return (
    <p className={bad ? panel.error : panel.done} role={bad ? "alert" : "status"}>
      {text}
      {fields.length > 0 && ` ${fields.map((name) => homeBannerFieldLabels[name]).join(", ")}.`}
    </p>
  );
}

function State({ state }: { state: HomeBannerState }) {
  const label = homeBannerStates[state];
  return state === "live" ? <PanelLight>{label}</PanelLight> : label;
}

const back = { href: homeBannerPath, label: "Baneri" };

/**
 * "Baneri": the administration's own banner of the home page, which is never charged, names no
 * price and grants no mark, and the way to the ones bought with credits.
 */
export function HomeBannerAdminScreen({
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
  if (!data) return <AdminUnavailable title="Baneri" back={contentBack} />;
  const now = Date.now();
  const form = (
    <BannerForm banner={editing} operatorId={data.operatorId} save={save} invalid={fields} />
  );
  if (editing)
    return (
      <AdminScreen title="Uredi baner" back={back} design="home-banner-admin">
        <Notice notice={notice} fields={fields} />
        <div className={panel.halves}>
          <div>{form}</div>
          <div>
            <PanelList>
              <PanelFact label="Stanje">
                <State state={homeBannerState(editing, now)} />
              </PanelFact>
            </PanelList>
            {editing.active && (
              <form action={switchOff} className={styles.form}>
                <input type="hidden" name="operator" value={data.operatorId} />
                <input type="hidden" name="id" value={editing.id} />
                <button className={panel.quiet} type="submit">
                  Isključi baner
                </button>
              </form>
            )}
            <form action={remove} className={panel.card}>
              <h2 className={panel.cardTitle}>Obriši baner</h2>
              <p className={panel.lead}>
                Brisanje je trajno: baner i slika nestaju i ne mogu se vratiti.
              </p>
              <input type="hidden" name="operator" value={data.operatorId} />
              <input type="hidden" name="id" value={editing.id} />
              <label className={styles.check}>
                <input type="checkbox" name="confirm" required />
                Potvrđujem trajno brisanje ovog banera
              </label>
              <button className={panel.danger} type="submit">
                Trajno obriši baner
              </button>
            </form>
          </div>
        </div>
      </AdminScreen>
    );
  return (
    <AdminScreen
      title="Baneri"
      back={contentBack}
      lead="Naš baner na početnoj postavlja samo administracija. Ne naplaćuje se i ne dolazi s članarinom."
      design="home-banner-admin"
    >
      <Notice notice={notice} fields={fields} />
      <div className={panel.halves}>
        <div>
          <PanelGroup title="Naši baneri">
            {data.banners.length > 0 ? (
              data.banners.map((banner) => (
                <PanelItem
                  key={banner.id}
                  title={<bdi>{banner.title}</bdi>}
                  sub={
                    <>
                      <bdi>{banner.businessTitle ?? banner.url}</bdi>
                      {" · "}
                      {bosnianDateTime(banner.startsAt)}
                      {banner.endsAt && ` – ${bosnianDateTime(banner.endsAt)}`}
                    </>
                  }
                  end={<State state={homeBannerState(banner, now)} />}
                  href={`${homeBannerPath}?uredi=${banner.id}`}
                />
              ))
            ) : (
              <p className={panel.empty}>Još nema nijednog banera.</p>
            )}
          </PanelGroup>
          <PanelGroup title="Plaćeni baneri">
            <PanelItem
              title="Plaćena mjesta"
              sub="Baneri koje su djelatnosti kupile kreditima"
              href={sponsoredBannersPath}
            />
          </PanelGroup>
        </div>
        <div>{form}</div>
      </div>
    </AdminScreen>
  );
}

function BannerForm({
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
  const bad = (name: HomeBannerField) => (invalid.includes(name) ? true : undefined);
  return (
    <form action={save} className={`${panel.card} ${styles.form}`}>
      <h2 className={panel.cardTitle}>{banner ? "Izmjena banera" : "Novi baner"}</h2>
      <input type="hidden" name="operator" value={operatorId} />
      {banner && <input type="hidden" name="id" value={banner.id} />}
      {banner && <input type="hidden" name="version" value={banner.version} />}

      <label className={panel.field}>
        <span>Djelatnost</span>
        <input
          className={panel.input}
          name="business"
          dir="ltr"
          defaultValue={banner?.businessId ?? ""}
          aria-invalid={bad("target")}
          aria-describedby="banner-target-hint"
        />
      </label>
      <div className={panel.field}>
        <label className={panel.field}>
          <span>Ili link</span>
          <input
            className={panel.input}
            name="url"
            dir="ltr"
            maxLength={homeBannerLimits.url}
            defaultValue={banner?.url ?? ""}
            aria-invalid={bad("target")}
            aria-describedby="banner-target-hint"
          />
        </label>
        <p id="banner-target-hint" className={styles.hint}>
          Zalijepi link profila djelatnosti ili njen ID. Bez djelatnosti upiši link: stranicu
          AhiBizza (/mapa) ili https adresu.
        </p>
      </div>
      <label className={panel.field}>
        <span>Naslov</span>
        <input
          className={panel.input}
          name="title"
          dir="auto"
          required
          minLength={homeBannerLimits.title.min}
          maxLength={homeBannerLimits.title.max}
          defaultValue={banner?.title ?? ""}
          aria-invalid={bad("title")}
        />
      </label>
      <label className={panel.field}>
        <span>Podnaslov</span>
        <input
          className={panel.input}
          name="subtitle"
          dir="auto"
          maxLength={homeBannerLimits.subtitle}
          defaultValue={banner?.subtitle ?? ""}
          aria-invalid={bad("subtitle")}
        />
      </label>
      <label className={panel.field}>
        <span>Tekst dugmeta</span>
        <input
          className={panel.input}
          name="ctaLabel"
          dir="auto"
          maxLength={homeBannerLimits.cta.max}
          defaultValue={banner?.ctaLabel ?? homeBannerDefaultCta}
          aria-invalid={bad("ctaLabel")}
        />
      </label>
      <div className={panel.field}>
        <div className={styles.pair}>
          <label className={panel.field}>
            <span>Početak</span>
            <input
              className={panel.input}
              name="startsAt"
              type="datetime-local"
              required
              defaultValue={sarajevoField(banner?.startsAt ?? new Date())}
              aria-invalid={bad("startsAt")}
              aria-describedby="banner-time-hint"
            />
          </label>
          <label className={panel.field}>
            <span>Kraj</span>
            <input
              className={panel.input}
              name="endsAt"
              type="datetime-local"
              defaultValue={banner?.endsAt ? sarajevoField(banner.endsAt) : ""}
              aria-invalid={bad("endsAt")}
              aria-describedby="banner-time-hint"
            />
          </label>
        </div>
        <p id="banner-time-hint" className={styles.hint}>
          Vrijeme u Sarajevu. Bez kraja baner stoji dok ga ne isključiš.
        </p>
      </div>
      <div className={panel.field}>
        <label className={panel.field}>
          <span>Redoslijed</span>
          <input
            className={panel.input}
            name="position"
            type="number"
            inputMode="numeric"
            min={0}
            max={homeBannerLimits.position}
            defaultValue={banner?.position ?? 0}
            aria-invalid={bad("position")}
            aria-describedby="banner-position-hint"
          />
        </label>
        <p id="banner-position-hint" className={styles.hint}>
          Kad ih stoji više, na početnoj je onaj s manjim brojem.
        </p>
      </div>
      {banner?.image && (
        // The administration's own preview: the route gives it only to the administration.
        // biome-ignore lint/performance/noImgElement: a private preview, never optimized or cached.
        <img
          className={styles.preview}
          src={`/api/home-banner/${banner.id}/image?pregled=1&v=${banner.image.version}`}
          alt="Slika banera"
          width={banner.image.width}
          height={banner.image.height}
        />
      )}
      <div className={panel.field}>
        <label className={panel.field}>
          <span>Slika</span>
          <input
            className={panel.input}
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-describedby="banner-image-hint"
          />
        </label>
        <p id="banner-image-hint" className={styles.hint}>
          JPG, PNG ili WebP, do 900 KB. Široka slika.
        </p>
      </div>
      {banner?.image && (
        <label className={styles.check}>
          <input type="checkbox" name="dropImage" />
          Ukloni sliku
        </label>
      )}
      <label className={styles.check}>
        <input type="checkbox" name="active" defaultChecked={banner?.active ?? true} />
        Uključen
      </label>
      <button className={panel.main} type="submit">
        Sačuvaj
      </button>
    </form>
  );
}
