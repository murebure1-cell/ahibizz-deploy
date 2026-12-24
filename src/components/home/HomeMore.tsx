import Image from "next/image";
import Link from "next/link";
import type { Translate } from "../../lib/i18n/translate";
import styles from "./home-more.module.css";

/** Up to three small pictures laid over each other; decorative. */
export function PhotoStack({ photos, small }: { photos: readonly string[]; small?: boolean }) {
  return (
    <span className={styles.stack} data-small={small || undefined} aria-hidden="true">
      {photos.slice(0, 3).map((src) => (
        <span key={src}>
          <Image src={src} alt="" fill sizes="80px" unoptimized />
        </span>
      ))}
    </span>
  );
}

/** The last card of a sideways row: "Pogledaj više" opens everything the row is taken from. */
export function HomeMoreCard({
  href,
  title,
  photos,
  t,
}: {
  href: string;
  title: string;
  photos: readonly string[];
  t: Translate;
}) {
  return (
    <Link
      href={href}
      className={styles.more}
      aria-label={t("{title}: pogledaj više", { title })}
      data-design="home-more"
    >
      <PhotoStack photos={photos} />
      <strong>{t("Pogledaj više")}</strong>
    </Link>
  );
}
