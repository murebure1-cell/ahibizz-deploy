import Link from "next/link";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { landingAnchors, landingPaths, landingSisters } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import { DotCharacter } from "../brand/DotCharacter";
import shared from "./landing.module.css";
import styles from "./landing-sisters.module.css";

/** The two marks of the drawing: a heart for the women-only service, a medal for the benefits. */
const icons = {
  heart: (
    <path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10Z" />
  ),
  award: (
    <>
      <circle cx="12" cy="9" r="5.5" />
      <path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7" />
    </>
  ),
} as const;

/**
 * "Za sestre." (WebPocetna, approved 2026-12-02): Dot in a soft coral scarf
 * beside what sisters find here.
 * "Usluga samo za žene" works today (the owner marks it herself, SisterLedSetting); the benefits
 * are a switch in the account's settings, which the second item links to (a guest is asked to
 * sign in first, and while the app is closed is sent on to "Uskoro otvaramo"). The button makes
 * an account like every other: the account is the same for all.
 */
export async function LandingSisters() {
  const t = await getLandingTranslator();
  const items = [
    { icon: "heart", ...landingSisters.womenOnly, action: undefined },
    { icon: "award", ...landingSisters.benefits },
  ] as const;
  return (
    <section className={`${shared.band} ${styles.band}`} id={landingAnchors.sisters}>
      <div className={shared.wrap}>
        <div className={styles.panel}>
          <div className={styles.figure}>
            <DotCharacter variant="sister" className={styles.dot} still />
          </div>
          <div className={styles.body}>
            <div className={shared.intro}>
              <h2 className={shared.title}>{t(landingSisters.title)}</h2>
              <p className={shared.lead}>{t(landingSisters.lead)}</p>
            </div>
            <ul className={styles.items}>
              {items.map((item) => (
                <li className={styles.item} key={item.title}>
                  <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
                    {icons[item.icon]}
                  </svg>
                  <div className={styles.itemText}>
                    <h3 className={styles.itemTitle}>{t(item.title)}</h3>
                    <p className={styles.itemBody}>{t(item.text)}</p>
                    {item.action && (
                      <Link
                        className={styles.itemLink}
                        href={accountShortcuts.settings}
                        prefetch={false}
                      >
                        {t(item.action)}
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <div className={styles.action}>
              <Link className={`button button-primary ${shared.cta}`} href={landingPaths.register}>
                {t(landingSisters.action)}
              </Link>
              <p className={styles.note}>{t(landingSisters.actionNote)}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
