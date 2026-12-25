"use client";

import Image from "next/image";
import Link from "next/link";
import type { AccountOverviewFacts } from "../../lib/account-overview";
import { type BusinessGap, completenessOfBusiness } from "../../lib/business-completeness";
import { businessMediaUrl } from "../../lib/business-media";
import { businessSuspended } from "../../lib/directory-client";
import { msg } from "../../lib/i18n/translate";
import type { OwnBusinessWarnings } from "../../lib/moderation";
import { ownBusinessState } from "../../lib/own-businesses";
import { packageName } from "../../lib/packages";
import { sizedBusinessImage } from "../../lib/public-business";
import type { ReelAllowance } from "../../lib/reel-allowance";
import { sponsoredPath } from "../../lib/sponsored";
import type { DirectoryBusiness } from "../../server/directory/types";
import { AhiMark } from "../AhiMark";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./my-businesses-start.module.css";

/** The next thing to add, in the app's words and order. */
const steps: [BusinessGap, string][] = [
  ["cover", msg("dodaj naslovnu sliku")],
  ["logo", msg("dodaj logo")],
  ["description", msg("dodaj opis")],
  ["phone", msg("dodaj telefon")],
  ["address", msg("dodaj adresu")],
  ["mapPoint", msg("postavi tačku na karti")],
  ["hours", msg("dodaj radno vrijeme")],
  ["subcategory", msg("izaberi šta radiš")],
];

const photoOf = (business: DirectoryBusiness) => {
  const asset = business.media?.cover ?? business.media?.gallery[0] ?? business.media?.logo;
  return asset ? sizedBusinessImage(businessMediaUrl(business.id, asset, "mine"), 160) : null;
};

/**
 * How "Moje djelatnosti" opens on a phone, as in the Play app: the membership with its places,
 * "Istakni se", then the businesses. A press on one opens everything that belongs to it.
 */
export function MyBusinessesStart({
  items,
  facts,
  reels,
  categories,
  warnings,
  archived,
  onOpen,
}: {
  items: DirectoryBusiness[];
  /** Null until read, or when it cannot be: the card and "Istakni se" are then left out. */
  facts: AccountOverviewFacts | null;
  reels: ReelAllowance | null;
  categories: readonly { id: string; name: string; parentId: string | null }[];
  warnings: Map<string, OwnBusinessWarnings>;
  archived: boolean;
  onOpen: (id: string) => void;
}) {
  const t = useT();
  const limit = facts?.businessLimit ?? null;
  const first = items.find((item) => item.status === "published" && !businessSuspended(item));
  const photo = first && photoOf(first);
  return (
    <div className={styles.start}>
      {facts?.package && !archived && (
        <section className={styles.places} aria-label={t("Članarina")}>
          <p>
            <strong>{t("{tier} članarina", { tier: packageName(facts.package) })}</strong>
            {limit !== null && (
              <span>{t("{used} od {limit} djelatnosti", { used: facts.businesses, limit })}</span>
            )}
          </p>
          {limit !== null && limit <= 12 && (
            <div aria-hidden="true">
              {Array.from({ length: limit }, (_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the places never change order.
                <i key={index} data-used={index < facts.businesses ? "" : undefined} />
              ))}
            </div>
          )}
          {reels && reels.limit !== null && (
            <span>
              {reels.period === "week"
                ? t("Reelsi ove sedmice: {used} od {limit}", {
                    used: reels.used,
                    limit: reels.limit,
                  })
                : t("Reelsi danas: {used} od {limit}", { used: reels.used, limit: reels.limit })}
            </span>
          )}
        </section>
      )}
      {facts?.sponsored && first && !archived && (
        <Link className={styles.promote} href={sponsoredPath} prefetch={false}>
          <span>
            <strong>{t("Istakni se")}</strong>
            <span>{t("Budi prvi koga vide u tvom gradu.")}</span>
            <em>
              {t("Izaberi mjesto")}
              <Icon name="chevron" />
            </em>
          </span>
          <span className={styles.race} aria-hidden="true">
            <span>
              <i />
              <b />
            </span>
            <span>
              <i />
              <b />
            </span>
            <span className={styles.mine}>
              <i>
                {photo ? (
                  <Image src={photo} alt="" width={31} height={31} unoptimized />
                ) : (
                  <AhiMark size={18} />
                )}
              </i>
              <b />
              <small>1</small>
            </span>
          </span>
        </Link>
      )}
      {items.length > 0 && (
        <ul className={styles.list}>
          {items.map((item) => {
            const warning = warnings.get(item.id);
            const suspended = businessSuspended(item) || warning?.suspended;
            const state = suspended
              ? { text: msg("Suspendovana"), tone: "danger" }
              : ownBusinessState(item);
            const gaps =
              item.status === "published" ? completenessOfBusiness(item, categories) : [];
            const next = steps.find(([gap]) => gaps.includes(gap));
            const image = photoOf(item);
            const category = categories.find((entry) => entry.id === item.categoryId)?.name;
            return (
              <li key={item.id}>
                <button type="button" onClick={() => onOpen(item.id)}>
                  <span className={styles.photo} aria-hidden="true">
                    {image ? (
                      <Image src={image} alt="" width={62} height={62} unoptimized />
                    ) : (
                      item.title.slice(0, 1).toLocaleUpperCase("bs")
                    )}
                  </span>
                  <span className={styles.who}>
                    <strong dir="auto">{item.title}</strong>
                    <span dir="auto">
                      {[category && t(category), item.city?.trim()].filter(Boolean).join(" · ")}
                    </span>
                    <span
                      className={styles.state}
                      data-tone={state.tone ?? (item.status === "published" ? "ok" : undefined)}
                    >
                      {t(state.text)}
                    </span>
                    {warning && !suspended && warning.count > 0 && (
                      <span className={styles.warning}>
                        {t("Opomena {count} od 3", { count: warning.count })}
                      </span>
                    )}
                    {next && (
                      <span>
                        {t("Profil {percent}%", {
                          percent: Math.round(((8 - gaps.length) / 8) * 100),
                        })}{" "}
                        · {t(next[1])}
                      </span>
                    )}
                  </span>
                  <Icon name="chevron" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
