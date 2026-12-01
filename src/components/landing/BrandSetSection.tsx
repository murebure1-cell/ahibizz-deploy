import type { CSSProperties } from "react";
import { brandSetImage, landingSet, landingShowcase } from "../../lib/landing";
import { getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import { LeatherBag } from "./LeatherBag";
import { LogoPattern } from "./LogoPattern";
import shared from "./landing.module.css";
import styles from "./landing-set.module.css";

/**
 * One picture of the set: 1536 by 1024 WebP, with a 768 wide copy for small places. Below the
 * fold, so it loads late; its size is set, so nothing moves when it arrives.
 */
function SetImage({
  name,
  alt,
  sizes,
  className,
  style,
}: {
  name: string;
  alt: string;
  sizes: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    // biome-ignore lint/performance/noImgElement: Static WebP in two sizes; the image optimiser is not used on this app (see the hero's mock pictures).
    <img
      className={className}
      style={style}
      {...brandSetImage(name)}
      sizes={sizes}
      width={1536}
      height={1024}
      alt={alt}
      loading="lazy"
      decoding="async"
    />
  );
}

/**
 * "AhiBizz set" on the landing page, as drawn on "Web početna" (2026-11-30): the whole set with
 * the slogan, the planner's open pages one after another, the leather bag and the other pieces.
 * The pictures are illustrations and the set is not on sale: no price and nothing to buy, and
 * the page says so under it. At rest, under reduced motion and without script everything stands
 * still and visible, the planner showing its first open page.
 */
export async function BrandSetSection() {
  const t = await getTranslator();
  const bagTitle = `${landingShowcase.set}-torba`;
  const { planner, bag } = landingSet;
  return (
    <section className={`${shared.band} ${shared.bandPatterned}`} id={landingShowcase.set}>
      <span className={shared.bandPattern} aria-hidden="true">
        <LogoPattern soft />
      </span>
      <div className={`${shared.wrap} ${styles.stack}`}>
        <div className={styles.head} data-reveal>
          <div className={shared.intro}>
            <p className={shared.eyebrow}>
              {t("AhiBizz set")}
              <span className={styles.chip}>{t("Uskoro")}</span>
            </p>
            <h2 className={shared.title}>{t(landingSet.title)}</h2>
          </div>
          <p className={`${shared.lead} ${styles.lead}`}>{t(landingSet.lead)}</p>
        </div>

        <figure className={styles.hero} data-reveal>
          <SetImage
            className={styles.heroImage}
            name={landingSet.hero.image}
            alt={t(landingSet.hero.alt)}
            sizes="(max-width: 1280px) 100vw, 1120px"
          />
          <span className={styles.scrim} aria-hidden="true" />
          <figcaption className={styles.slogan}>
            <span className={styles.sloganEyebrow}>{t(landingSet.sloganEyebrow)}</span>
            <span className={styles.sloganText}>
              {landingSet.slogan.map((line) => (
                <span className={styles.sloganLine} key={line}>
                  {t(line)}
                </span>
              ))}
            </span>
          </figcaption>
        </figure>

        <div className={`${styles.panel} ${styles.planner}`} data-reveal>
          <div className={styles.plannerIntro}>
            <div className={styles.panelText}>
              <p className={styles.panelEyebrow}>{t(planner.eyebrow)}</p>
              <h3>{t(planner.title)}</h3>
              <p>{t(planner.text)}</p>
            </div>
            <div className={styles.cover}>
              <SetImage
                name={planner.cover.image}
                alt={t(planner.cover.alt)}
                sizes="(max-width: 960px) 100vw, 380px"
              />
            </div>
          </div>
          <div className={styles.plannerPages}>
            {/* The four open pages slide in one after another (WebPocetna st-page, 18 s). */}
            <figure className={styles.pages} aria-label={t(planner.pagesLabel)}>
              {planner.pages.map((page, index) => (
                <SetImage
                  className={styles.page}
                  style={{ "--page": index } as CSSProperties}
                  key={page.image}
                  name={page.image}
                  alt={t(page.alt)}
                  sizes="(max-width: 960px) 100vw, 640px"
                />
              ))}
            </figure>
            <ol className={styles.pageList}>
              {planner.pages.map((page, index) => (
                <li key={page.image} style={{ "--page": index } as CSSProperties}>
                  <span className={styles.progress} aria-hidden="true">
                    <span className={styles.progressFill} />
                  </span>
                  <b>{t(page.title)}</b>
                  <span className={styles.pageText}>{t(page.text)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <article className={`${styles.panel} ${styles.bag}`} aria-labelledby={bagTitle} data-reveal>
          <div className={styles.panelText}>
            <p className={styles.panelEyebrow}>{t(bag.eyebrow)}</p>
            <h3 id={bagTitle}>{t(bag.title)}</h3>
            <p>{t(bag.text)}</p>
          </div>
          <div className={styles.bagStage} role="img" aria-label={t(bag.label)}>
            <LeatherBag />
          </div>
          <ul className={styles.bagPoints}>
            {bag.points.map((point) => (
              <li key={point.title}>
                <span className={styles.dot} aria-hidden="true" />
                <span className={styles.point}>
                  <b>{t(point.title)}</b>
                  <span className={styles.pointText}>{t(point.text)}</span>
                </span>
              </li>
            ))}
          </ul>
        </article>

        <div className={styles.items} data-reveal="stagger">
          {landingSet.items.map((item, index) => {
            const wide = index === landingSet.items.length - 1;
            return (
              <article
                className={`${styles.item}${wide ? ` ${styles.itemWide}` : ""}`}
                key={item.image}
              >
                <div className={styles.itemPicture}>
                  <SetImage
                    name={item.image}
                    alt={t(item.alt)}
                    sizes={
                      wide ? "(max-width: 960px) 100vw, 560px" : "(max-width: 960px) 50vw, 280px"
                    }
                  />
                </div>
                <div className={styles.itemText}>
                  <h3>{t(item.title)}</h3>
                  <p>{t(item.text)}</p>
                </div>
              </article>
            );
          })}
        </div>
        <p className={styles.note} data-reveal>
          <Icon name="info" />
          {t(landingSet.note)}
        </p>
      </div>
    </section>
  );
}
