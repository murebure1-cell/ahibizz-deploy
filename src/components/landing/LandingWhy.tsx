import { landingAnchors } from "../../lib/landing";
import { landingWhy } from "../../lib/landing-tour";
import { getTranslator } from "../../server/i18n";
import styles from "./landing-why.module.css";
import { whyMap } from "./why-map";

/**
 * "Zašto AhiBizz" (WebPocetna, approved 2026-12-02): a dark band in both themes with the slogan,
 * a dotted map that joins Bosnia and Herzegovina to seven cities of the diaspora, three reasons
 * and one plain sentence that promises nothing. The map is still. On a phone it shows Europe
 * only and names the two cities across the ocean under it.
 */
export async function LandingWhy() {
  const t = await getTranslator();
  const { home, europe } = whyMap;
  // On a phone the picture is enlarged and moved so only the box "europe" shows.
  const crop = {
    "--why-crop-ratio": `${europe.width} / ${europe.height}`,
    "--why-crop-width": `${((whyMap.width / europe.width) * 100).toFixed(3)}%`,
    "--why-crop-left": `${((-europe.x / europe.width) * 100).toFixed(3)}%`,
    "--why-crop-top": `${((-europe.y / europe.height) * 100).toFixed(3)}%`,
  } as React.CSSProperties;
  const titleId = `${landingAnchors.why}-naslov`;
  return (
    <section className={styles.band} id={landingAnchors.why} aria-labelledby={titleId}>
      <div className={styles.frame}>
        <h2 className={styles.slogan} id={titleId}>
          {t(landingWhy.slogan[0])} <span>{t(landingWhy.slogan[1])}</span>
        </h2>
        <div className={styles.map} role="img" aria-label={t(landingWhy.mapLabel)}>
          <div className={styles.crop} style={crop}>
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${whyMap.width} ${whyMap.height}`}
              width={whyMap.width}
              height={whyMap.height}
            >
              <path className={styles.land} d={whyMap.dots} />
              {whyMap.cities.map((city) => (
                <path className={styles.arc} d={city.arc} key={`arc-${city.name}`} />
              ))}
              {whyMap.cities.map((city) => (
                <g key={city.name}>
                  <circle className={styles.city} cx={city.x} cy={city.y} r="3.5" />
                  <text
                    className={styles.cityName}
                    x={city.label.x}
                    y={city.label.y}
                    textAnchor={city.label.anchor}
                  >
                    {t(city.name)}
                  </text>
                </g>
              ))}
              <circle className={styles.homeGlow} cx={home.x} cy={home.y} r="15" />
              <circle className={styles.home} cx={home.x} cy={home.y} r="6.5" />
              <text className={styles.homeName} x={home.x} y={home.y + 36} textAnchor="middle">
                {t(landingWhy.home)}
              </text>
            </svg>
          </div>
          <span className={styles.far} aria-hidden="true">
            {t(landingWhy.farCities)}
          </span>
        </div>
        <div className={styles.points}>
          {landingWhy.points.map((point) => (
            <div className={styles.point} key={point.title}>
              <h3>{t(point.title)}</h3>
              <p>{t(point.text)}</p>
            </div>
          ))}
        </div>
        <p className={styles.small}>{t(landingWhy.small)}</p>
      </div>
    </section>
  );
}
