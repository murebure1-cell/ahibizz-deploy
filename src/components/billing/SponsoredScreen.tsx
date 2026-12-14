"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { accountDateInSentence } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  type SponsoredDays,
  type SponsoredKind,
  sponsoredDays,
  sponsoredImageMaxBytes,
  sponsoredLines,
  sponsoredNames,
  sponsoredPath,
} from "../../lib/sponsored";
import type { SponsoredState } from "../../server/promotions/sponsored";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import styles from "./billing.module.css";
import { creditCount } from "./credit-count";
import own from "./sponsored.module.css";

/**
 * "Sponzorisano" (board Sponzorisano, 2026-12-07): the balance, the four places of one business
 * and switching a place on. What a place costs, whether the balance is enough and whether the
 * place is free is decided by the server alone; the screen only shows its answer.
 */
type Answer =
  | { kind: "done"; banner: boolean }
  | { kind: "short"; missing: number }
  | { kind: "taken"; until: string | null }
  | { kind: "problem"; text: string };

const tooLarge = msg("Slika je veća od 1 MB.");
const problems: Record<string, string> = {
  ALREADY_ON: msg("Ovo mjesto je već uključeno."),
  MEDIA_TOO_LARGE: tooLarge,
  MEDIA_INVALID: msg("Slika nije ispravna. Pošalji JPG, PNG ili WebP."),
  IMAGE_REQUIRED: msg("Dodaj sliku banera."),
  CITY_UNKNOWN: msg("Izaberi grad s liste."),
  CITY_REQUIRED: msg("Djelatnost nema upisan grad."),
};
const generic = msg("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo.");

export function SponsoredScreen({
  accountId,
  initial,
}: {
  accountId: string;
  initial: SponsoredState;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [chosen, setChosen] = useState<SponsoredKind | null>(null);
  const [days, setDays] = useState<SponsoredDays>(7);
  const [city, setCity] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const requestId = useRef<string | null>(null);
  const { balance, business, prices } = initial;
  const credits = (count: number) => creditCount(t, locale, count);
  // The founder spends without a balance (2026-12-07): it reads ∞ and nothing is missing.
  const unlimited = initial.unlimited === true;
  const stock = unlimited ? "∞" : credits(balance);

  const open = (kind: SponsoredKind) => {
    setChosen(kind);
    setDays(7);
    setCity(
      kind === "banner" && business?.city
        ? (initial.cities.find((name) => name.toLowerCase() === business.city?.toLowerCase()) ?? "")
        : "",
    );
    setImage(null);
    setAnswer(null);
    requestId.current = crypto.randomUUID();
  };
  const price = chosen ? prices[chosen][days] : 0;
  const missing = unlimited ? 0 : Math.max(0, price - balance);
  const scopeReady =
    chosen === "banner" ? Boolean(city) : chosen === "nearby" ? Boolean(business?.city) : true;
  const ready = chosen !== null && !missing && scopeReady && (chosen !== "banner" || image);

  async function switchOn() {
    if (!chosen || !business || !ready || busy) return;
    setBusy(true);
    setAnswer(null);
    const form = new FormData();
    form.set("requestId", requestId.current ?? crypto.randomUUID());
    form.set("businessId", business.id);
    form.set("kind", chosen);
    form.set("days", String(days));
    if (chosen === "banner" && image) {
      form.set("city", city);
      form.set("image", image);
    }
    try {
      const response = await fetch("/api/checkout/sponsored", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "X-AhiBizz-Account-ID": accountId },
        body: form,
      });
      const body = (await response.json().catch(() => null)) as {
        code?: string;
        missing?: number;
        until?: string | null;
      } | null;
      if (response.ok) {
        setAnswer({ kind: "done", banner: chosen === "banner" });
        setChosen(null);
        requestId.current = null;
        router.refresh();
      } else if (body?.code === "NOT_ENOUGH_CREDITS" && typeof body.missing === "number")
        setAnswer({ kind: "short", missing: body.missing });
      else if (body?.code === "PLACE_TAKEN")
        setAnswer({ kind: "taken", until: typeof body.until === "string" ? body.until : null });
      else setAnswer({ kind: "problem", text: problems[body?.code ?? ""] ?? generic });
    } catch {
      setAnswer({ kind: "problem", text: generic });
    } finally {
      setBusy(false);
    }
  }

  const buy = (
    <Link className={own.buy} href="/naplata/krediti">
      {t("Kupi kredite")}
    </Link>
  );
  const rule = (
    <p className={styles.lead}>
      {t("Uvijek nosi oznaku „Sponzorisano”. Ne daje oznaku provjere ni Halal oznaku.")}
    </p>
  );
  const short = answer?.kind === "short" ? answer.missing : missing;

  return (
    <div className={`${styles.page} ${styles.membership}`}>
      <div className={styles.top} data-screen-bar="">
        <Link
          className={`${styles.round} ${styles.phoneOnly}`}
          href="/naplata/krediti"
          aria-label={t("Nazad")}
        >
          <Icon name="chevron" aria-hidden="true" />
        </Link>
        <Link className={`${styles.back} ${styles.desktopOnly}`} href="/naplata/krediti">
          <Icon name="chevron" aria-hidden="true" />
          {t("Ahi krediti")}
        </Link>
      </div>
      <div className={styles.column}>
        <h1 className={styles.title}>{t("Sponzorisano")}</h1>
        {rule}
        {/* The balance as drawn ("koristenje"): the count first, the word under it. */}
        <div className={own.balance}>
          <span>
            <strong>{t("Stanje: {credits}", { credits: stock })}</strong>
            {t("Ahi krediti")}
          </span>
          {buy}
        </div>
        {initial.businesses.length > 1 && business && (
          <nav className={own.chips} aria-label={t("Djelatnost")}>
            {initial.businesses.map((entry) => (
              <Link
                key={entry.id}
                className={own.chip}
                href={`${sponsoredPath}?djelatnost=${encodeURIComponent(entry.id)}`}
                aria-current={entry.id === business.id ? "page" : undefined}
                replace
              >
                {entry.title}
              </Link>
            ))}
          </nav>
        )}
        {answer?.kind === "done" && (
          <p role="status" className={styles.note}>
            {answer.banner && !unlimited
              ? t("Slika je poslana administraciji. Baner se prikazuje kad je odobri.")
              : t("Mjesto je uključeno.")}
          </p>
        )}
        {!business ? (
          <p className={styles.note}>{t("Za Sponzorisano ti treba objavljena djelatnost.")}</p>
        ) : (
          <section className={styles.group}>
            <h2 className={styles.groupTitle}>{t("Mjesta prikaza")}</h2>
            <div className={own.places}>
              {initial.places.map((place) => (
                <div key={place.kind} className={own.place}>
                  <div className={own.placeTop}>
                    <div>
                      <strong>{t(sponsoredNames[place.kind])}</strong>
                      <p>
                        {place.state === "pending"
                          ? t("{city} · slika je poslana administraciji", {
                              city: place.scope ?? "",
                            })
                          : place.state === "active" && place.scope
                            ? place.scope
                            : t(sponsoredLines[place.kind])}
                      </p>
                      {place.state === "off" && (
                        <p className={own.price}>
                          {t("od {credits}", { credits: credits(prices[place.kind][7]) })}
                        </p>
                      )}
                    </div>
                    <span className={own.state} data-state={place.state}>
                      {place.state === "active" && place.endsAt
                        ? t("Aktivno do {date}", { date: accountDateInSentence(place.endsAt) })
                        : place.state === "pending"
                          ? t("Čeka odobrenje")
                          : t("Nije uključeno")}
                    </span>
                  </div>
                  {place.state === "off" && (
                    <button
                      type="button"
                      className={own.switch}
                      aria-expanded={chosen === place.kind}
                      aria-label={t("Uključi: {place}", { place: t(sponsoredNames[place.kind]) })}
                      onClick={() => open(place.kind)}
                    >
                      {t("Uključi mjesto")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
        {/* Switching a place on comes up as a sheet over the places, as drawn. */}
        {chosen && business && (
          <Sheet
            open
            onClose={() => setChosen(null)}
            title={t("Uključi: {place}", { place: t(sponsoredNames[chosen]) })}
            closeLabel={t("Zatvori")}
          >
            <div className={own.panel}>
              <div className={own.step}>
                <span className={own.stepTitle}>{t("Mjesto")}</span>
                <span className={own.rule}>{t(sponsoredLines[chosen])}</span>
              </div>
              {chosen === "banner" && (
                <label className={own.step}>
                  <span className={own.stepTitle}>{t("Grad")}</span>
                  <select
                    className={own.picker}
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                  >
                    <option value="">{t("Izaberi grad")}</option>
                    {initial.cities.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {chosen === "nearby" && (
                <div className={own.step}>
                  <span className={own.stepTitle}>{t("Grad")}</span>
                  <span>{business.city ?? t("Djelatnost nema upisan grad.")}</span>
                </div>
              )}
              {chosen === "category" && (
                <div className={own.step}>
                  <span className={own.stepTitle}>{t("Kategorija")}</span>
                  <span>{business.category ?? "—"}</span>
                </div>
              )}
              <fieldset className={own.step}>
                <legend>{t("Trajanje")}</legend>
                <div className={own.days} role="radiogroup" aria-label={t("Trajanje")}>
                  {sponsoredDays.map((count) => (
                    // biome-ignore lint/a11y/useSemanticElements: drawn as cards, one of three.
                    <button
                      key={count}
                      type="button"
                      role="radio"
                      aria-checked={days === count}
                      className={own.day}
                      onClick={() => {
                        setDays(count);
                        if (answer?.kind === "short") setAnswer(null);
                      }}
                    >
                      <span className={own.dot} aria-hidden="true" />
                      <strong>{t("{count} dana", { count })}</strong>
                      <span>{credits(prices[chosen][count])}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
              {chosen === "banner" && (
                <label className={own.file}>
                  <Icon name="camera" aria-hidden="true" />
                  <span>
                    <strong>{image ? image.name : t("Dodaj sliku")}</strong>
                    {t("1600 × 1200, do 1 MB. Prikazuje se kad je administracija odobri.")}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      if (file && file.size > sponsoredImageMaxBytes) {
                        setImage(null);
                        setAnswer({ kind: "problem", text: tooLarge });
                      } else {
                        setImage(file);
                        if (answer?.kind === "problem") setAnswer(null);
                      }
                    }}
                  />
                </label>
              )}
              <p className={own.rule}>
                {t("Uvijek nosi oznaku „Sponzorisano”. Ne daje oznaku provjere ni Halal oznaku.")}
              </p>
              {short > 0 ? (
                <div role="status" className={own.short}>
                  <strong>{t("Nedostaje {credits}", { credits: credits(short) })}</strong>
                  <span>
                    {t("Za {days} dana treba {price}. Imaš {balance}.", {
                      days,
                      price: credits(price),
                      balance: credits(balance),
                    })}
                  </span>
                  {buy}
                </div>
              ) : (
                <div className={own.sums}>
                  <span>{t("Stanje: {credits}", { credits: stock })}</span>
                  {!unlimited && (
                    <span>{t("Poslije: {credits}", { credits: credits(balance - price) })}</span>
                  )}
                </div>
              )}
              {answer?.kind === "taken" && (
                <p role="alert" className={styles.problem}>
                  {answer.until
                    ? t("Ovo mjesto je trenutno zauzeto do {date}.", {
                        date: accountDateInSentence(answer.until),
                      })
                    : t("Ovo mjesto je trenutno zauzeto.")}
                </p>
              )}
              {answer?.kind === "problem" && (
                <p role="alert" className={styles.problem}>
                  {t(answer.text)}
                </p>
              )}
              <button
                type="button"
                className={`button button-primary ${own.submit}`}
                disabled={!ready || busy || short > 0}
                onClick={switchOn}
              >
                {t("Uključi · {credits}", { credits: credits(price) })}
              </button>
              <button type="button" className={styles.textAction} onClick={() => setChosen(null)}>
                {t("Odustani")}
              </button>
            </div>
          </Sheet>
        )}
      </div>
    </div>
  );
}
