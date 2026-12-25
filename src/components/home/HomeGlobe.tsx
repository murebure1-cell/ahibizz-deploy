import Image from "next/image";
import Link from "next/link";
import type { Translate } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import styles from "./home-globe.module.css";

/** "Naša mreža u svijetu" as in the Play app: the Earth at night at the end, the way to the globe. */
export function HomeGlobe({ t }: { t: Translate }) {
  return (
    <Link href="/mapa" className={styles.card} data-design="home-globe">
      <span className={styles.ball} aria-hidden="true">
        <Image src="/images/pocetna/globus.webp" alt="" fill sizes="290px" unoptimized />
      </span>
      <span className={styles.kicker}>
        <Icon name="globe" />
        {t("Globus")}
      </span>
      <span className={styles.words}>
        <strong>{t("Naša mreža u svijetu")}</strong>
        <span>{t("Okreni globus i otvori državu.")}</span>
        <span className={styles.pill}>{t("Otvori globus")}</span>
      </span>
    </Link>
  );
}
