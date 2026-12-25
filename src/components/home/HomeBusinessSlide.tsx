import Image from "next/image";
import Link from "next/link";
import type { Translate } from "../../lib/i18n/translate";
import {
  type PublicBusinessView,
  safeBusinessImage,
  sizedBusinessImage,
} from "../../lib/public-business";
import { Icon, type IconName } from "../Icon";
import styles from "./home-slides.module.css";

/** A business as one slide of the home: its cover, a tag, the name, kind · place and "Pogledaj". */
export function HomeBusinessSlide({
  business,
  tag,
  icon,
  t,
}: {
  business: PublicBusinessView;
  tag: string;
  icon?: IconName;
  t: Translate;
}) {
  const image = safeBusinessImage(business.image) ?? business.gallery?.[0];
  const kind = business.subcategoryName || business.categoryName;
  return (
    <Link className={styles.slide} href={`/djelatnosti/${business.id}`}>
      {image && (
        <Image
          src={sizedBusinessImage(image.src, 960)}
          alt=""
          fill
          sizes="calc(100vw - 40px)"
          unoptimized
        />
      )}
      <span className={styles.tag}>
        {icon && <Icon name={icon} />}
        {tag}
      </span>
      <span className={styles.words}>
        <span className={styles.text}>
          <span className={styles.title} dir="auto">
            {business.title}
          </span>
          <span className={styles.line}>
            {[kind ? t(kind) : null, business.city?.trim()].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className={styles.pill}>{t("Pogledaj")}</span>
      </span>
    </Link>
  );
}
