import Link from "next/link";
import type { Translate } from "../../../lib/i18n/translate";
import type { CommunityVision, HeadquartersModelContent } from "../../../lib/landing";
import { Icon } from "../../Icon";
import shared from "../landing.module.css";
import { WebIcon } from "../web-icons";
import { HeadquartersModel } from "./HeadquartersModel";
import styles from "./vision.module.css";

/** The viewer is a client component; its labels go to it already translated. */
function translatedModel(t: Translate, model: HeadquartersModelContent): HeadquartersModelContent {
  return {
    ...model,
    poster: { ...model.poster, alt: t(model.poster.alt) },
    title: t(model.title),
    loading: t(model.loading),
    failed: t(model.failed),
    unsupported: t(model.unsupported),
    retry: t(model.retry),
    fullscreen: t(model.fullscreen),
    exitFullscreen: t(model.exitFullscreen),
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
 * "Naša vizija" on /zajednica, as the fifth version draws it (prototype "Web i ulaz", vizija):
 * the plan, the owner's model of the headquarters (the app's own viewer, unchanged), the rooms
 * it is planned to have, the plain note that it is a concept and that nothing is collected for
 * it, and for a guest the way to make an account.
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
    <section className={shared.section} id="nasa-vizija" aria-labelledby="nasa-vizija-naslov">
      <div className={shared.wrap}>
        <div className={shared.rowHead}>
          <div>
            <h2 id="nasa-vizija-naslov">{t(vision.title)}</h2>
            <p>{t(vision.text)}</p>
          </div>
        </div>

        <HeadquartersModel labels={translatedModel(t, vision.model)} />

        <h3 className={styles.spacesTitle}>{t(vision.spacesTitle)}</h3>
        <ul className={shared.items}>
          {vision.spaces.map((space) => (
            <li key={space.title}>
              <Icon name={space.icon} />
              <div>
                <strong>{t(space.title)}</strong>
                <span>{t(space.text)}</span>
              </div>
            </li>
          ))}
        </ul>

        <p className={`${shared.notice} ${styles.note}`}>
          <WebIcon name="info" />
          <span>{t(vision.note)}</span>
        </p>
        {joinHref && (
          <div className={shared.actions}>
            <Link className={`button button-primary ${shared.press}`} href={joinHref}>
              {t(vision.cta)}
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
