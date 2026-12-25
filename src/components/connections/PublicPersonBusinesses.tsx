"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import { localNumber } from "../../lib/number-format";
import {
  PersonBusinessesError,
  type PersonBusinessesPage,
  type PersonBusinessesRequest,
  personBusinessesRequest,
  readPersonBusinessesPage,
} from "../../lib/person-businesses";
import {
  type PublicBusinessView,
  safeBusinessImage,
  sizedBusinessImage,
} from "../../lib/public-business";
import head from "../account/owner-profile.module.css";
import { BusinessPattern, type ProfileTier } from "../account/ProfileHead";
import { useI18n, useT } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { phFullStar } from "../ph-full-icons";
import { Ph } from "../ui/Panel";
import styles from "./person-businesses.module.css";

/** A business as its photograph; its logo on the pattern of the membership while it has none. */
function BusinessPhoto({ business, tier }: { business: PublicBusinessView; tier: ProfileTier }) {
  const { t, locale } = useI18n();
  const photo = safeBusinessImage(business.image ?? business.gallery?.[0]);
  const logo = safeBusinessImage(business.logo);
  return (
    <Link href={`/djelatnosti/${business.id}`} className={head.photo} data-tier={tier}>
      {photo ? (
        // biome-ignore lint/performance/noImgElement: already cut to size by the server.
        <img src={sizedBusinessImage(photo.src, 960)} alt="" />
      ) : (
        <BusinessPattern logo={logo ? sizedBusinessImage(logo.src, 480) : null} />
      )}
      <span className={head.caption}>
        <strong>
          <bdi>{business.title}</bdi>
        </strong>
        <span>
          {business.rating && business.rating.count > 0 && (
            <b>
              <Ph icon={phFullStar} size={16} />
              {localNumber(
                locale,
                Math.round((business.rating.sum / business.rating.count) * 10) / 10,
              )}
            </b>
          )}
          <bdi>
            {[t(business.subcategoryName ?? business.categoryName ?? ""), business.city]
              .filter(Boolean)
              .join(" · ")}
          </bdi>
        </span>
      </span>
    </Link>
  );
}

export function PublicPersonBusinesses({
  personId,
  request = personBusinessesRequest,
  preview = false,
  title = msg("Moje djelatnosti"),
  tier,
  onSister,
}: {
  personId: string;
  request?: PersonBusinessesRequest;
  preview?: boolean;
  /** The heading; the profile owner's own page says "Moje djelatnosti". */
  title?: string;
  tier: ProfileTier;
  /** Whether one of them says "Vlasnica je sestra". */
  onSister?: (sister: boolean) => void;
}) {
  const t = useT();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PersonBusinessesPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const revision = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh explicitly retries a failed public read.
  useEffect(() => {
    const current = ++revision.current;
    const controller = new AbortController();
    setData(null);
    setError("");
    setLoading(true);
    if (preview && request === personBusinessesRequest) {
      setError(t("Djelatnosti nisu dostupne u ovom pregledu."));
      setLoading(false);
      return () => controller.abort();
    }
    void request(personId, page, { signal: controller.signal })
      .then((value) => {
        const next = readPersonBusinessesPage(value, page);
        if (controller.signal.aborted || current !== revision.current) return;
        setData(next);
        onSister?.(next.items.some((business) => business.sisterLed));
      })
      .catch((failure) => {
        if (!controller.signal.aborted && current === revision.current)
          setError(
            failure instanceof PersonBusinessesError && failure.status === 404
              ? t("Ovaj profil nije javno dostupan.")
              : t(
                  "Djelatnosti trenutno nisu dostupne. Osvježi stranicu ili pokušaj za nekoliko minuta.",
                ),
          );
      })
      .finally(() => {
        if (!controller.signal.aborted && current === revision.current) setLoading(false);
      });
    return () => {
      controller.abort();
      revision.current++;
    };
  }, [personId, page, request, preview, refresh]);
  const hasMore = data?.page === page && data.hasMore;
  return (
    <section className={styles.workspace} aria-label={t(title)} aria-busy={loading}>
      <h2>{t(title)}</h2>
      {loading && <LoadingSkeleton label={t("Dohvaćanje djelatnosti…")} rows={2} />}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setRefresh((value) => value + 1)}>
            {t("Pokušaj ponovo")}
          </button>
        </div>
      )}
      {data?.items.length === 0 && <p>{t("Nema objavljenih djelatnosti.")}</p>}
      <div className={styles.list}>
        {data?.items.map((business) => (
          <BusinessPhoto key={business.id} business={business} tier={tier} />
        ))}
      </div>
      {(page > 1 || hasMore) && (
        <nav className={styles.pagination} aria-label={t("Stranice djelatnosti")}>
          <button
            type="button"
            disabled={loading || page === 1}
            onClick={() => setPage((value) => value - 1)}
          >
            {t("Prethodna")}
          </button>
          <span>{page}</span>
          <button
            type="button"
            disabled={loading || !hasMore || page >= 999}
            onClick={() => setPage((value) => value + 1)}
          >
            {t("Sljedeća")}
          </button>
        </nav>
      )}
    </section>
  );
}
