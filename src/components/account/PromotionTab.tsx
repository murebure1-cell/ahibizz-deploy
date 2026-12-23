"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { shortDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { localNumber } from "../../lib/number-format";
import { countryLabel } from "../../lib/people";
import {
  hasReach,
  type SponsoredDays,
  type SponsoredKind,
  type SponsoredReach,
  sponsoredChoicePath,
  sponsoredDays,
  sponsoredKinds,
  sponsoredNames,
  sponsoredReaches,
  widerReaches,
} from "../../lib/sponsored";
import type { SponsoredPlace, SponsoredState } from "../../server/promotions/sponsored";
import { creditCount } from "../billing/CreditsScreen";
import { useI18n } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { phCheck, phFullMegaphone, phFullStorefront, phMapPin } from "../ph-full-icons";
import { phImage, phMagnifyingGlass, phSquaresFour } from "../ph-icons";
import { Ph } from "../ui/Panel";
import styles from "./promotion-tab.module.css";

const icons = {
  banner: phImage,
  nearby: phMapPin,
  category: phSquaresFour,
  home: phMagnifyingGlass,
} as const;
const lines: Record<SponsoredKind, string> = {
  banner: msg("Velika slika na početnoj"),
  nearby: msg("Prvi na listi i na mapi"),
  category: msg("Prvi u svojoj kategoriji"),
  home: msg("Prvi kad neko traži"),
};
/** Waiting for approval, or already on at least as widely: nothing to switch on there. */
const closed = (place: SponsoredPlace | undefined, reach: SponsoredReach) =>
  place?.state === "pending" ||
  (place?.state === "active" &&
    (!hasReach(place.kind) || !widerReaches(place.reach).includes(reach)));

function Pick<T extends string | number>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: { id: T; name: string }[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <section className={styles.section}>
      <h2>{label}</h2>
      <fieldset className={styles.pick} aria-label={label}>
        {options.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)}>
            {name}
          </button>
        ))}
      </fieldset>
    </section>
  );
}

/**
 * "Isticanje" on an owner's profile (drawing of 2026-12-23): the business leaps to the first
 * place, then where, how long and which place. It spends nothing: the button opens
 * "Sponzorisano" with the choice made, and that page asks and switches the place on.
 */
export function PromotionTab({
  accountId,
  offered,
  images,
}: {
  accountId: string;
  /** Credits exist for this account. */
  offered: boolean;
  /** The pictures of the own businesses, by id. */
  images: Map<string, string>;
}) {
  const { t, locale } = useI18n();
  const [state, setState] = useState<SponsoredState | null>(null);
  const [failed, setFailed] = useState(!offered);
  const [business, setBusiness] = useState<string | null>(null);
  const [reach, setReach] = useState<SponsoredReach>("city");
  const [days, setDays] = useState<SponsoredDays>(7);
  const [picked, setPicked] = useState<SponsoredKind | null>(null);
  useEffect(() => {
    if (!offered) return;
    const controller = new AbortController();
    fetch(`/api/credits/sponsored${business ? `?business=${business}` : ""}`, {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
      headers: { "X-AhiBizz-Account-ID": accountId },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`sponsored_${response.status}`);
        const next = (await response.json()) as SponsoredState;
        if (!controller.signal.aborted) setState(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [accountId, offered, business]);

  if (failed)
    return (
      <p role="status" className={styles.quiet}>
        {t("Isticanje trenutno nije dostupno. Pokušaj ponovo kasnije.")}
      </p>
    );
  if (!state) return <LoadingSkeleton label={t("Učitavanje…")} />;
  const chosen = state.business;
  if (!chosen)
    return (
      <p role="status" className={styles.quiet}>
        {t("Za Sponzorisano ti treba objavljena djelatnost.")}
      </p>
    );
  const place = (kind: SponsoredKind) => state.places.find((item) => item.kind === kind);
  const free = sponsoredKinds.filter((kind) => !closed(place(kind), reach));
  const kind = picked && free.includes(picked) ? picked : (free[0] ?? null);
  const price = (of: SponsoredKind) =>
    hasReach(of) ? state.reachPrices[of][reach][days] : state.prices[of][days];
  const standing = (of: SponsoredKind) => {
    const item = place(of);
    if (item?.state === "pending") return t("Čeka odobrenje");
    if (item?.state === "active" && item.endsAt)
      return t("Aktivno do {date}", { date: shortDate(item.endsAt) });
    const until = (hasReach(of) && item?.reachTaken?.[reach]) || item?.takenUntil;
    return until ? t("Zauzeto do {date}", { date: shortDate(until) }) : t(lines[of]);
  };
  const href = kind ? sponsoredChoicePath({ business: chosen.id, kind, reach, days }) : null;
  const image = images.get(chosen.id);
  const go = (look: string | undefined, content: ReactNode) =>
    href && (
      <Link href={href} prefetch={false} className={look}>
        {content}
      </Link>
    );
  const reachName: Record<SponsoredReach, string> = {
    city: chosen.city ?? t("Grad"),
    country:
      chosen.countryCode === "BA"
        ? t("Cijela BiH")
        : countryLabel(chosen.countryCode, locale) || t("Država"),
    world: t("Svijet"),
  };
  return (
    <div className={styles.promotion} data-design="promotion-tab">
      <div className={styles.first}>
        <div>
          <strong>{t("Budi prvi")}</strong>
          <p>{t("Neka ljudi prvo vide {title}.", { title: chosen.title })}</p>
          {go(styles.start, t("Istakni se"))}
        </div>
        <div className={styles.race} aria-hidden="true">
          <span className={styles.other}>
            <i />
            <i />
          </span>
          <span className={styles.other}>
            <i />
            <i />
          </span>
          <span className={styles.own}>
            {image ? (
              // biome-ignore lint/performance/noImgElement: the small copy of the own photo.
              <img src={image} alt="" />
            ) : (
              <Ph icon={phFullStorefront} size={26} />
            )}
            <b dir="auto">{chosen.title}</b>
            <em>1</em>
          </span>
        </div>
      </div>
      {state.businesses.length > 1 && (
        <select
          className={styles.business}
          aria-label={t("Djelatnost")}
          value={chosen.id}
          onChange={(event) => setBusiness(event.target.value)}
        >
          {state.businesses.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      )}
      <div className={styles.choices}>
        <div className={styles.scope}>
          <Pick
            label={t("Gdje da te vide")}
            options={sponsoredReaches.map((id) => ({ id, name: reachName[id] }))}
            value={reach}
            onPick={setReach}
          />
          <Pick
            label={t("Koliko dugo")}
            options={sponsoredDays.map((id) => ({ id, name: t("{n} dana", { n: id }) }))}
            value={days}
            onPick={setDays}
          />
        </div>
        <section className={`${styles.section} ${styles.where}`}>
          <h2>{t("Izaberi mjesto")}</h2>
          <div className={styles.places} role="radiogroup" aria-label={t("Izaberi mjesto")}>
            {sponsoredKinds.map((id) => (
              // biome-ignore lint/a11y/useSemanticElements: drawn as whole rows, one of four.
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={kind === id}
                disabled={closed(place(id), reach)}
                onClick={() => setPicked(id)}
              >
                <Ph icon={icons[id]} size={26} />
                <span className={styles.name}>
                  <strong>{t(sponsoredNames[id])}</strong>
                  {standing(id)}
                </span>
                <span className={styles.price}>
                  <strong>{localNumber(locale, price(id))}</strong>
                  {t("kredita")}
                </span>
                <span className={styles.mark}>
                  <Ph icon={phCheck} size={14} />
                </span>
              </button>
            ))}
          </div>
        </section>
        <div className={styles.buy}>
          {kind &&
            go(
              styles.call,
              <>
                <Ph icon={phFullMegaphone} size={22} />
                <span>
                  {t("Istakni djelatnost za {credits}", {
                    credits: creditCount(t, locale, price(kind)),
                  })}
                </span>
              </>,
            )}
          <p className={styles.quiet}>
            {t(
              "Djelatnost nosi oznaku „Sponzorisano”. Kad vrijeme istekne, sama se vraća na svoje mjesto.",
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
