import Image from "next/image";
import type { CSSProperties } from "react";
import { landingAbout } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import { AhiLogo } from "../brand/AhiLogo";
import { DotLoop } from "../brand/DotCharacter";
import { Icon } from "../Icon";
import shared from "./landing.module.css";
import styles from "./landing-clip.module.css";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** A map pin as drawn in the clip. */
function Pin({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <span className={cx(styles.pin, className)} style={style}>
      <svg viewBox="0 0 26 32" aria-hidden="true">
        <path d="M13 31s11-9.5 11-18A11 11 0 0 0 2 13c0 8.5 11 18 11 18Z" />
        <circle cx="13" cy="13" r="4.2" />
      </svg>
    </span>
  );
}

/** Two links of a chain: the partnership. */
function ChainMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7" />
    </svg>
  );
}

/** Where the cities stand on the globe, in the clip's own 1040 by 585 units. */
const cities = [
  { x: 230, y: 132, name: landingAbout.phone.cities[0] },
  { x: 180, y: 236, name: landingAbout.phone.cities[1] },
  { x: 566, y: 424, name: landingAbout.phone.cities[2] },
];
/** The pins on the map screen, in the phone screen's 226 by 470 units. */
const pins = [
  { x: 38, y: 118 },
  { x: 150, y: 98 },
  { x: 108, y: 210 },
  { x: 182, y: 248 },
  { x: 64, y: 330 },
];
const at = (x: number, y: number) => ({ "--x": x, "--y": y }) as CSSProperties;

/**
 * The Dot clip of "Šta je AhiBizz?" (approved drawing of 2026-12-02), one of the page's four
 * moving places: a 16-second loop (--motion-clip) in which Dot introduces itself in a typed
 * bubble, then the phone shows a made-up restaurant visible all over the globe, a partnership
 * and the map, while the captions beside it change, and the clip ends on its last card. It runs
 * only while on the screen (data-loop, LandingLoops). At rest and under reduced motion it stands
 * on that last card. A picture, hidden from assistive technology; LandingAbout says the same in
 * words. Only opacity and transform move.
 */
export async function LandingClip() {
  const t = await getLandingTranslator();
  const { intro, scenes, end, phone } = landingAbout;
  return (
    <div className={styles.clip} aria-hidden="true" data-loop="">
      <div className={styles.captions}>
        {scenes.map((scene, index) => (
          <div className={cx(styles.caption, styles[`c${index + 1}`])} key={scene.pill}>
            <span className={styles.captionPill}>
              <Icon name={index === 1 ? "people" : "globe"} />
              {t(scene.pill)}
            </span>
            <span className={styles.captionTitle}>{t(scene.title)}</span>
            <span className={styles.captionText}>{t(scene.text)}</span>
          </div>
        ))}
        <div className={cx(styles.caption, styles.c4)}>
          <AhiLogo className={styles.captionLogo} decorative />
          <span className={styles.captionTitle}>{t(end.title)}</span>
          <span className={styles.captionText}>{t(end.text)}</span>
        </div>
      </div>
      <div className={styles.stage}>
        <div className={styles.scene}>
          <div className={styles.globe}>
            <span className={styles.globeGlow} />
            <svg className={styles.globeDraw} viewBox="0 0 480 480" aria-hidden="true">
              <defs>
                <pattern id="ahi-clip-dots" width="9" height="9" patternUnits="userSpaceOnUse">
                  <circle cx="4.5" cy="4.5" r="1.8" />
                </pattern>
                <clipPath id="ahi-clip-ball">
                  <circle cx="240" cy="240" r="200" />
                </clipPath>
              </defs>
              <circle className={styles.globeOrbit} cx="240" cy="240" r="228" />
              <circle className={styles.globeBall} cx="240" cy="240" r="200" />
              <g clipPath="url(#ahi-clip-ball)">
                <path
                  className={styles.globeLand}
                  d="M86 150c40-30 96-38 126-16 22 16 6 44 30 58 26 16 58-8 70 22 10 26-30 40-26 70 4 26 34 32 26 60-10 30-58 26-80 6-22-20-8-50-38-62-30-12-66 10-90-12-24-22-38-90-18-126Zm214-60c30-8 70 6 86 34 12 22-6 40-30 36-22-4-34-24-56-30-20-6-24-34 0-40Z"
                />
                <ellipse className={styles.globeLine} cx="240" cy="240" rx="200" ry="70" />
                <ellipse className={styles.globeLine} cx="240" cy="240" rx="80" ry="200" />
                <ellipse className={styles.globeLine} cx="240" cy="240" rx="150" ry="200" />
                <path className={styles.globeLine} d="M40 240h400M240 40v400" />
              </g>
            </svg>
          </div>
          {cities.map((city, index) => (
            <span
              className={cx(styles.city, styles[`d${index + 1}`])}
              key={city.name}
              style={at(city.x, city.y)}
            >
              <span className={styles.cityDot} />
              <span className={styles.cityName}>{city.name}</span>
            </span>
          ))}
          <span className={styles.dot}>
            <DotLoop className={styles.dotDraw} />
          </span>
          <div className={styles.phone}>
            <span className={shared.example}>{t("Primjer")}</span>
            <div className={styles.screen}>
              <div className={cx(styles.layer, styles.s1)}>
                <span className={styles.cover}>
                  <Image src="/preview/cafe.webp" alt="" width={226} height={150} />
                </span>
                <span className={cx(styles.profile, styles.s1b)}>
                  <span className={styles.initials}>RS</span>
                  <b>{phone.business}</b>
                  <small>{t(phone.line)}</small>
                  <span className={styles.open}>
                    <span />
                    {t(phone.open)}
                  </span>
                </span>
                <span className={cx(styles.buttons, styles.s1c)}>
                  <span className={styles.mint}>
                    <Icon name="message" />
                    {t(phone.message)}
                  </span>
                  <span className={styles.line}>
                    <Icon name="calendar" />
                    {t(phone.book)}
                  </span>
                </span>
                <span className={cx(styles.offers, styles.s1d)}>
                  <small>{t(phone.offer)}</small>
                  {phone.offers.map((offer) => (
                    <span className={styles.offer} key={offer.name}>
                      <span className={styles.offerMark} />
                      <span>
                        <b>{t(offer.name)}</b>
                        <small>{t(offer.note)}</small>
                      </span>
                    </span>
                  ))}
                </span>
              </div>
              <div className={cx(styles.layer, styles.network, styles.s2)}>
                <b className={styles.networkTitle}>{t(phone.network)}</b>
                <small className={styles.networkLead}>{t(phone.networkLead)}</small>
                <span className={styles.person}>
                  <Image src="/preview/cafe.webp" alt="" width={44} height={44} />
                  <span>
                    <b>{phone.business}</b>
                    <small>{t(phone.line)}</small>
                  </span>
                </span>
                <span className={styles.link}>
                  <span className={styles.linkTrack} />
                  <span className={cx(styles.linkFill, styles.s2l)} />
                  <span className={cx(styles.linkMark, styles.s2i)}>
                    <ChainMark />
                  </span>
                </span>
                <span className={cx(styles.person, styles.s2b)}>
                  <Image src="/preview/service.webp" alt="" width={44} height={44} />
                  <span>
                    <b>{phone.partner}</b>
                    <small>{t(phone.partnerLine)}</small>
                  </span>
                </span>
                <span className={cx(styles.partners, styles.s2c)}>
                  <Icon name="check" />
                  {t(phone.partners)}
                </span>
              </div>
              <div className={cx(styles.layer, styles.map, styles.s3)}>
                <svg
                  className={styles.mapDraw}
                  viewBox="0 0 226 470"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    className={styles.mapPark}
                    d="M132 300 C160 286 196 292 236 318 L236 400 C196 404 156 392 132 360 Z"
                  />
                  <path className={styles.mapRiver} d="M-10 186 C52 150 104 236 240 198" />
                  <g className={styles.mapRoad}>
                    <path d="M36 -10 L70 480" />
                    <path d="M-10 336 L240 282" />
                    <path d="M176 -10 L146 480" />
                  </g>
                  <g className={styles.mapStreet}>
                    <path d="M-10 92 L240 70" />
                    <path d="M-10 250 L240 236" />
                    <path d="M-10 420 L240 400" />
                    <path d="M110 -10 L118 480" />
                  </g>
                </svg>
                <span className={styles.search}>
                  <Icon name="search" />
                  {t(phone.nearby)}
                </span>
                {pins.map((pin, index) => (
                  <Pin
                    className={styles[`pin${index + 1}`]}
                    key={`${pin.x}-${pin.y}`}
                    style={at(pin.x, pin.y)}
                  />
                ))}
                <span className={styles.mapLabel}>
                  <b>{phone.business}</b>
                  <small>{t(phone.nearbyLine)}</small>
                </span>
                <span className={styles.world}>
                  <Icon name="globe" />
                  {t(phone.world)}
                </span>
              </div>
            </div>
          </div>
          <div className={styles.bubble}>
            <span className={styles.typedRow}>
              <span className={cx(styles.typed, styles.typedTitle)}>
                {t(intro.title)}
                <span className={cx(styles.cursor, styles.ty1)} />
              </span>
            </span>
            <span className={styles.typedRow}>
              <span className={cx(styles.typed, styles.typedText)}>
                {t(intro.text)}
                <span className={cx(styles.cursor, styles.ty2)} />
              </span>
            </span>
          </div>
        </div>
      </div>
      <span className={styles.progress}>
        <span />
      </span>
    </div>
  );
}
