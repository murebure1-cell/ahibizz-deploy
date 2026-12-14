import Image from "next/image";
import Link from "next/link";
import { businessAmenities } from "../../../lib/business-details";
import { type FeaturedTile, type featuredBlock, homeLine, hoursLine } from "../../../lib/home-web";
import type { Translate } from "../../../lib/i18n/translate";
import { messageLink } from "../../../lib/messaging";
import {
  type PublicBusinessView,
  safeBusinessImage,
  sizedBusinessImage,
} from "../../../lib/public-business";
import { AhiMark } from "../../AhiMark";
import { BusinessRating } from "../../directory/BusinessRating";
import { Icon } from "../../Icon";
import { VerificationBadge } from "../../VerificationBadge";
import { HomeDistance } from "../HomeDistance";
import { HomeOpenPill } from "../HomeOpenPill";
import styles from "./web-home.module.css";

type Block = ReturnType<typeof featuredBlock<PublicBusinessView>>;
type Tile = FeaturedTile<PublicBusinessView>;

const profile = (business: PublicBusinessView) => `/djelatnosti/${business.id}`;

function kindOf(business: PublicBusinessView, t: Translate) {
  const kind = business.subcategoryName || business.categoryName;
  return kind ? t(kind) : null;
}

/**
 * "Istaknuto · bira administracija": the businesses the administration chose (home_featured),
 * and the free appointment today by the existing rule in a place of its own, marked as what it
 * is. One card is drawn with its details; two or three make the mosaic. Being chosen is no
 * verification and grants no mark.
 */
export function HomeWebFeatured({ block, t }: { block: Block; t: Translate }) {
  if (!block.layout) return null;
  return (
    <section className={styles.section} aria-labelledby="home-web-featured">
      <div className={styles.head}>
        <h2 id="home-web-featured">
          {block.heading === "featured" ? t("Istaknuto") : t("Slobodan termin danas")}
        </h2>
        {block.heading === "featured" && (
          <span className={styles.headSub}>{t("bira administracija")}</span>
        )}
      </div>
      {block.layout === "single" && block.tiles[0] ? (
        <FeatureCard tile={block.tiles[0]} t={t} />
      ) : (
        <div className={styles.mosaic} data-count={block.tiles.length}>
          {block.tiles.map((tile, index) => (
            <MosaicTile key={tile.business.id} tile={tile} large={index === 0} t={t} />
          ))}
        </div>
      )}
    </section>
  );
}

function Photo({ business, sizes }: { business: PublicBusinessView; sizes: string }) {
  const image = safeBusinessImage(business.image) ?? safeBusinessImage(business.logo);
  return image ? (
    <Image src={sizedBusinessImage(image.src, 960)} alt="" fill sizes={sizes} unoptimized />
  ) : (
    <span className={styles.blank} aria-hidden="true">
      <AhiMark size={64} />
    </span>
  );
}

/** One business with its details: the drawing's large "Istaknuto" card. */
function FeatureCard({ tile, t }: { tile: Tile; t: Translate }) {
  const business = tile.business;
  const kind = kindOf(business, t);
  const address = [business.addressLine?.trim(), business.city?.trim()].filter(Boolean).join(", ");
  const hours = hoursLine(business.details, new Date());
  const amenities = (business.details?.amenities ?? [])
    .map((id) => businessAmenities.find((entry) => entry.id === id)?.label)
    .filter((label): label is (typeof businessAmenities)[number]["label"] => Boolean(label));
  return (
    <article
      className={`${styles.card} ${styles.feature}`}
      aria-labelledby={`home-feature-${business.id}`}
    >
      <div className={styles.featurePhoto}>
        <Photo business={business} sizes="(min-width: 1280px) 420px, 40vw" />
        <span className={styles.photoChip}>
          {tile.kind === "featured" ? t("Istaknuto") : t("Slobodan termin danas")}
        </span>
      </div>
      <div className={styles.featureBody}>
        <h3 className={styles.featureName}>
          <Link href={profile(business)} id={`home-feature-${business.id}`} dir="auto">
            {business.title}
          </Link>
          {business.verified && <VerificationBadge kind="business" />}
        </h3>
        <span className={styles.meta}>
          {kind && <span>{kind}</span>}
          {business.latitude !== null && business.longitude !== null && (
            <HomeDistance latitude={business.latitude} longitude={business.longitude} />
          )}
          <BusinessRating summary={business.reviews} inline />
        </span>
        {business.description && (
          <p className={styles.featureText} dir="auto">
            {business.description}
          </p>
        )}
        {tile.kind === "slot" ? (
          <div className={styles.slotBox}>
            <span className={styles.slotLabel}>
              {t("Slobodan termin danas")}
              <time dateTime={tile.startsAt}>{tile.time}</time>
            </span>
          </div>
        ) : (
          <span>
            <HomeOpenPill details={business.details} />
          </span>
        )}
        {(address || hours) && (
          <ul className={styles.facts}>
            {address && (
              <li>
                <Icon name="pin" />
                <span className={styles.factText} dir="auto">
                  {address}
                </span>
              </li>
            )}
            {hours && (
              <li>
                <Icon name="clock" />
                <span className={styles.factText}>{homeLine([hours], t)}</span>
              </li>
            )}
          </ul>
        )}
        {amenities.length > 0 && (
          <ul className={styles.amenities} aria-label={t("Pogodnosti")}>
            {amenities.map((label) => (
              <li key={label}>{t(label)}</li>
            ))}
          </ul>
        )}
        <div className={styles.actions}>
          {tile.kind === "slot" ? (
            <Link
              className={styles.button}
              href={`${profile(business)}#business-appointments`}
              prefetch={false}
            >
              {t("Zakaži")}
            </Link>
          ) : (
            <Link className={styles.button} href={profile(business)} prefetch={false}>
              {t("Pogledaj")}
            </Link>
          )}
          {tile.kind === "slot" ? (
            <Link className={styles.ghost} href={profile(business)} prefetch={false}>
              {t("Pogledaj")}
            </Link>
          ) : (
            <Link
              className={styles.ghost}
              href={messageLink({ kind: "business", targetId: business.id })}
              prefetch={false}
            >
              <Icon name="message" />
              {t("Poruka")}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

/** A photo tile of the mosaic; the whole tile is one link to the profile. */
function MosaicTile({ tile, large, t }: { tile: Tile; large: boolean; t: Translate }) {
  const business = tile.business;
  const kind = kindOf(business, t);
  const city = business.city?.trim() || null;
  return (
    <Link href={profile(business)} className={styles.mosaicTile} prefetch={false}>
      <Photo
        business={business}
        sizes={large ? "(min-width: 1280px) 470px, 45vw" : "(min-width: 1280px) 310px, 30vw"}
      />
      <span className={styles.scrim} aria-hidden="true" />
      {(tile.kind === "slot" || large) && (
        <span className={styles.photoChip}>
          {tile.kind === "slot"
            ? t("Slobodno danas u {time}", { time: tile.time })
            : t("Istaknuto")}
        </span>
      )}
      <span className={styles.mosaicBody}>
        <span className={styles.mosaicName}>
          <span dir="auto">{business.title}</span>
          {business.verified && <VerificationBadge kind="business" />}
        </span>
        <span className={styles.meta}>
          {kind && <span>{kind}</span>}
          {city && <span dir="auto">{city}</span>}
          <BusinessRating summary={business.reviews} inline />
        </span>
      </span>
    </Link>
  );
}
