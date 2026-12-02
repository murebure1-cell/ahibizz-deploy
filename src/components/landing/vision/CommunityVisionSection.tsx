import Link from "next/link";
import type { Translate } from "../../../lib/i18n/translate";
import type { CommunityVision, HeadquartersModelContent } from "../../../lib/landing";
import { Icon } from "../../Icon";
import shared from "../landing.module.css";
import { HeadquartersModel } from "./HeadquartersModel";
import styles from "./vision.module.css";

/** The viewer is a client component; its labels go to it already translated. */
function translatedModel(t: Translate, model: HeadquartersModelContent): HeadquartersModelContent {
  return {
    ...model,
    poster: { ...model.poster, alt: t(model.poster.alt) },
    open: t(model.open),
    openHint: t(model.openHint),
    dialogTitle: t(model.dialogTitle),
    close: t(model.close),
    loading: t(model.loading),
    progress: t(model.progress),
    assembling: t(model.assembling),
    failed: t(model.failed),
    retry: t(model.retry),
    hint: t(model.hint),
    viewsLabel: t(model.viewsLabel),
    tour: t(model.tour),
    views: {
      ugao: t(model.views.ugao),
      ulaz: t(model.views.ulaz),
      kafeterija: t(model.views.kafeterija),
      ptica: t(model.views.ptica),
    },
    timeLabel: t(model.timeLabel),
    times: { dan: t(model.times.dan), sumrak: t(model.times.sumrak), noc: t(model.times.noc) },
    canvasLabel: t(model.canvasLabel),
  };
}

/**
 * "Naša vizija" on /zajednica: the plan, the owner's model of the headquarters, the rooms it is
 * planned to have, the plain note that it is a concept and that nothing is collected for it, and
 * for a guest the way to make an account.
 */
export function CommunityVisionSection({
  vision,
  t,
  joinHref,
}: {
  vision: CommunityVision;
  t: Translate;
  /** Where "Budi dio zajednice" leads; none for a visitor who already has an account. */
  joinHref: string | null;
}) {
  return (
    <section className={shared.band} id="nasa-vizija" aria-labelledby="nasa-vizija-naslov">
      <div className={`${shared.wrap} ${styles.section}`}>
        <div className={shared.intro}>
          <p className={shared.eyebrow}>{t(vision.eyebrow)}</p>
          <h2 className={shared.title} id="nasa-vizija-naslov">
            {t(vision.title)}
          </h2>
          <p className={shared.lead}>{t(vision.text)}</p>
        </div>

        <HeadquartersModel labels={translatedModel(t, vision.model)} />

        <div className={styles.spaces}>
          <h3 className={styles.spacesTitle}>{t(vision.spacesTitle)}</h3>
          <ul className={styles.spaceList}>
            {vision.spaces.map((space) => (
              <li className={styles.space} key={space.title}>
                <span className={styles.spaceIcon} aria-hidden="true">
                  <Icon name={space.icon} />
                </span>
                <div>
                  <h4>{t(space.title)}</h4>
                  <p>{t(space.text)}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className={styles.closing}>
          <p className={styles.note}>{t(vision.note)}</p>
          {joinHref && (
            <Link className={`button button-primary ${shared.cta}`} href={joinHref}>
              {t(vision.cta)}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
