"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { accountDateInSentence } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { countryLabel } from "../../lib/people";
import {
  hasReach,
  reachNames,
  type SponsoredChoice,
  type SponsoredDays,
  type SponsoredKind,
  type SponsoredReach,
  sponsoredDays,
  sponsoredImageMaxBytes,
  sponsoredLines,
  sponsoredNames,
  sponsoredPath,
  widerReaches,
} from "../../lib/sponsored";
import type { SponsoredState } from "../../server/promotions/sponsored";
import { useWide } from "../account/use-wide";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { RowGroup, rowStyles, ScreenBar } from "../ui/Rows";
import { creditCount } from "./CreditsScreen";
import { Glyph, StepBar } from "./PayParts";
import pay from "./pay.module.css";

const placeGlyphs = { banner: "image", nearby: "pin", category: "grid", home: "search" } as const;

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
  COUNTRY_REQUIRED: msg("Djelatnost nema upisanu državu."),
};
const generic = msg("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo.");

export function SponsoredScreen({
  accountId,
  initial,
  start = null,
  back,
}: {
  accountId: string;
  initial: SponsoredState;
  /** The choice made on the profile's tab "Isticanje": its step is open at once. */
  start?: SponsoredChoice | null;
  /** Where it was opened from, the label already translated. */
  back: { href: string; label: string };
}) {
  const { t, locale } = useI18n();
  const wide = useWide();
  const router = useRouter();
  const { balance, business, prices } = initial;
  /** What a place can be switched on for: nothing while it waits or is on as widely as it can be. */
  const free = (kind: SponsoredKind) => {
    const place = initial.places.find((item) => item.kind === kind);
    if (place?.state !== "active") return place?.state === "off" ? widerReaches() : [];
    return hasReach(kind) ? widerReaches(place.reach) : [];
  };
  const ownCity = (kind: SponsoredKind) =>
    kind === "banner" && business?.city
      ? (initial.cities.find((name) => name.toLowerCase() === business.city?.toLowerCase()) ?? "")
      : "";
  const first = start && business && free(start.kind).length > 0 ? start : null;
  const [chosen, setChosen] = useState<SponsoredKind | null>(first?.kind ?? null);
  const [days, setDays] = useState<SponsoredDays>(first?.days ?? 7);
  const [reach, setReach] = useState<SponsoredReach>(() => {
    const open = first ? free(first.kind) : [];
    return first && open.includes(first.reach) ? first.reach : (open[0] ?? "city");
  });
  const [city, setCity] = useState(first ? ownCity(first.kind) : "");
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const requestId = useRef<string | null>(null);
  const credits = (count: number) => creditCount(t, locale, count);
  // The founder spends without a balance (2026-12-07): it reads ∞ and nothing is missing.
  const unlimited = initial.unlimited === true;
  const stock = unlimited ? "∞" : credits(balance);

  const open = (kind: SponsoredKind) => {
    setChosen(kind);
    setDays(7);
    // A running place is only widened, so its choice starts at the next reach.
    setReach(widerReaches(initial.places.find((place) => place.kind === kind)?.reach)[0] ?? "city");
    setCity(ownCity(kind));
    setImage(null);
    setAnswer(null);
    requestId.current = crypto.randomUUID();
  };
  const priceOf = (kind: SponsoredKind, at: SponsoredReach, count: SponsoredDays) =>
    hasReach(kind) ? initial.reachPrices[kind][at][count] : prices[kind][count];
  const price = chosen ? priceOf(chosen, reach, days) : 0;
  const standing = initial.places.find((place) => place.kind === chosen);
  const country = countryLabel(business?.countryCode, locale);
  const seen = (place: SponsoredState["places"][number]) =>
    place.reach === "world"
      ? t(reachNames.world)
      : place.reach === "country"
        ? country
        : hasReach(place.kind)
          ? place.kind === "banner"
            ? place.scope
            : business?.city
          : null;
  const missing = unlimited ? 0 : Math.max(0, price - balance);
  const scopeReady =
    chosen === null || chosen === "home" || (hasReach(chosen) && reach === "world")
      ? true
      : hasReach(chosen) && reach === "country"
        ? Boolean(business?.countryCode)
        : chosen === "banner"
          ? Boolean(city)
          : Boolean(business?.city);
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
    if (hasReach(chosen)) form.set("reach", reach);
    if (chosen === "banner" && image) {
      if (reach === "city") form.set("city", city);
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
    <Link className={pay.small} href="/naplata/krediti">
      {t("Kupi kredite")}
    </Link>
  );
  const rule = (
    <p className={rowStyles.footnote}>
      {t("Uvijek nosi oznaku „Sponzorisano”. Ne daje oznaku provjere ni Halal oznaku.")}
    </p>
  );
  const short = answer?.kind === "short" ? answer.missing : missing;

  // Switching a place on is a step of its own, as drawn ("Uključi mjesto").
  if (chosen && business)
    return (
      <div className={rowStyles.screen} data-design="sponsored-place">
        <StepBar
          title={t("Uključi: {place}", { place: t(sponsoredNames[chosen]) })}
          backLabel={t("Sponzorisano")}
          onBack={() => setChosen(null)}
        />
        <section aria-label={t("Uključi mjesto")}>
          <div className={`${rowStyles.card} ${pay.inset}`}>
            <div className={rowStyles.field}>
              <span>{t("Mjesto")}</span>
              <span>{t(sponsoredLines[chosen])}</span>
            </div>
            {chosen === "banner" && reach === "city" && (
              <label className={rowStyles.field}>
                <span>{t("Grad")}</span>
                <select value={city} onChange={(event) => setCity(event.target.value)}>
                  <option value="">{t("Izaberi grad")}</option>
                  {initial.cities.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(chosen === "nearby" || (chosen === "category" && reach === "city")) && (
              <div className={rowStyles.field}>
                <span>{t("Grad")}</span>
                <span>{business.city ?? t("Djelatnost nema upisan grad.")}</span>
              </div>
            )}
            {hasReach(chosen) && reach === "country" && (
              <div className={rowStyles.field}>
                <span>{t(reachNames.country)}</span>
                <span>{country || t("Djelatnost nema upisanu državu.")}</span>
              </div>
            )}
            {chosen === "category" && (
              <div className={rowStyles.field}>
                <span>{t("Kategorija")}</span>
                <span>{business.category ?? "—"}</span>
              </div>
            )}
          </div>
          {hasReach(chosen) && (
            <>
              <h2 className={pay.heading}>{t("Gdje se vidi")}</h2>
              <div className={pay.days} role="radiogroup" aria-label={t("Gdje se vidi")}>
                {widerReaches(standing?.reach).map((at) => (
                  // biome-ignore lint/a11y/useSemanticElements: drawn as cards, like the days below.
                  <button
                    key={at}
                    type="button"
                    role="radio"
                    aria-checked={reach === at}
                    className={pay.day}
                    onClick={() => {
                      setReach(at);
                      setAnswer(null);
                    }}
                  >
                    <strong>{t(reachNames[at])}</strong>
                    <span>{credits(priceOf(chosen, at, days))}</span>
                  </button>
                ))}
              </div>
              {standing?.reach && standing.endsAt && (
                <p className={rowStyles.footnote}>
                  {t("Sadašnje mjesto ostaje do {date}. Širi domet se plaća posebno.", {
                    date: accountDateInSentence(standing.endsAt),
                  })}
                </p>
              )}
            </>
          )}
          <h2 className={pay.heading}>{t("Trajanje")}</h2>
          <div className={pay.days} role="radiogroup" aria-label={t("Trajanje")}>
            {sponsoredDays.map((count) => (
              // biome-ignore lint/a11y/useSemanticElements: drawn as cards, one of three.
              <button
                key={count}
                type="button"
                role="radio"
                aria-checked={days === count}
                className={pay.day}
                onClick={() => {
                  setDays(count);
                  if (answer?.kind === "short") setAnswer(null);
                }}
              >
                <strong>{t("{count} dana", { count })}</strong>
                <span>{credits(priceOf(chosen, reach, count))}</span>
              </button>
            ))}
          </div>
          {rule}
          {chosen === "banner" && (
            <div className={`${rowStyles.card} ${pay.inset} ${pay.spaced}`}>
              <label className={`${rowStyles.row} ${pay.file}`} data-two="">
                <Glyph name="image" className={rowStyles.icon} />
                <span className={rowStyles.text}>
                  <span className={rowStyles.title}>{image ? image.name : t("Dodaj sliku")}</span>
                  <span className={rowStyles.sub}>
                    {t("1600 × 1200, do 1 MB. Prikazuje se kad je administracija odobri.")}
                  </span>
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
            </div>
          )}
          {short > 0 ? (
            <div role="status" className={`${pay.card} ${pay.short}`}>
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
            <div className={`${rowStyles.card} ${pay.inset} ${pay.spaced}`}>
              <div className={rowStyles.row}>
                <span className={rowStyles.text}>{t("Ahi krediti")}</span>
                <span className={rowStyles.value}>{stock}</span>
              </div>
              {!unlimited && (
                <div className={rowStyles.row}>
                  <span className={rowStyles.text}>{t("Poslije")}</span>
                  <strong className={pay.end}>{credits(balance - price)}</strong>
                </div>
              )}
            </div>
          )}
          {answer?.kind === "taken" && (
            <p role="alert" className={pay.problem}>
              {answer.until
                ? t("Ovo mjesto je trenutno zauzeto do {date}.", {
                    date: accountDateInSentence(answer.until),
                  })
                : t("Ovo mjesto je trenutno zauzeto.")}
            </p>
          )}
          {answer?.kind === "problem" && (
            <p role="alert" className={pay.problem}>
              {t(answer.text)}
            </p>
          )}
          <div className={pay.wide}>
            <button
              type="button"
              className="button button-primary"
              disabled={!ready || busy || short > 0}
              onClick={switchOn}
            >
              {t("Uključi · {credits}", { credits: credits(price) })}
            </button>
          </div>
          <button type="button" className={pay.textButton} onClick={() => setChosen(null)}>
            {t("Odustani")}
          </button>
        </section>
      </div>
    );

  return (
    <div className={rowStyles.screen} data-design="sponsored">
      {/* Beside the side menu the page is called as its item there. */}
      <ScreenBar
        title={wide ? t("Istakni se") : t("Sponzorisano")}
        backHref={back.href}
        backLabel={back.label}
      />
      {business && (
        <div className={`${rowStyles.card} ${pay.business}`}>
          <div className={rowStyles.row}>
            <Glyph name="store" className={rowStyles.icon} />
            <span className={rowStyles.text}>
              <span className={rowStyles.title}>{t("Djelatnost")}</span>
            </span>
            <span className={rowStyles.value}>{business.title}</span>
            {initial.businesses.length > 1 && (
              <>
                <Icon name="chevron" className={rowStyles.chevron} />
                <select
                  className={pay.picker}
                  aria-label={t("Djelatnost")}
                  value={business.id}
                  onChange={(event) =>
                    router.push(
                      `${sponsoredPath}?djelatnost=${encodeURIComponent(event.target.value)}`,
                    )
                  }
                >
                  {initial.businesses.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.title}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
      )}
      <div className={`${pay.card} ${pay.balanceRow}`}>
        <span>
          <span className={pay.label}>{t("Ahi krediti")}</span>
          <strong>{t("Stanje: {credits}", { credits: stock })}</strong>
        </span>
        {buy}
      </div>
      {answer?.kind === "done" && (
        <p role="status" className={pay.status}>
          {answer.banner && !unlimited
            ? t("Slika je poslana administraciji. Baner se prikazuje kad je odobri.")
            : t("Mjesto je uključeno.")}
        </p>
      )}
      {!business ? (
        <p className={rowStyles.footnote}>{t("Za Sponzorisano ti treba objavljena djelatnost.")}</p>
      ) : (
        <>
          <RowGroup title={t("Mjesta prikaza")}>
            {initial.places.map((place) => {
              const content = (
                <>
                  <Glyph name={placeGlyphs[place.kind]} className={rowStyles.icon} />
                  <span className={rowStyles.text}>
                    <span className={`${rowStyles.title} ${pay.strong}`}>
                      {t(sponsoredNames[place.kind])}
                    </span>
                    <span className={pay.state} data-state={place.state}>
                      {place.state === "active" && place.endsAt
                        ? t("Aktivno do {date}", { date: accountDateInSentence(place.endsAt) })
                        : place.state === "pending"
                          ? t("Čeka odobrenje")
                          : t("Nije uključeno")}
                    </span>
                    <span className={rowStyles.sub}>
                      {place.state === "off"
                        ? t("od {credits}", { credits: credits(prices[place.kind][7]) })
                        : place.state === "pending"
                          ? t("{city} · slika je poslana administraciji", {
                              city: seen(place) ?? "",
                            })
                          : place.kind === "category"
                            ? [place.scope, seen(place)].filter(Boolean).join(" · ")
                            : (seen(place) ?? place.scope ?? t(sponsoredLines[place.kind]))}
                    </span>
                  </span>
                </>
              );
              const wider = hasReach(place.kind) && widerReaches(place.reach).length > 0;
              return place.state === "off" || (place.state === "active" && wider) ? (
                <button
                  key={place.kind}
                  type="button"
                  className={`${rowStyles.row} ${pay.place}`}
                  onClick={() => open(place.kind)}
                >
                  {content}
                  {place.state === "active" && (
                    <span className={rowStyles.value}>{t("Proširi")}</span>
                  )}
                  <Icon name="chevron" className={rowStyles.chevron} />
                </button>
              ) : (
                <div key={place.kind} className={`${rowStyles.row} ${pay.place}`}>
                  {content}
                </div>
              );
            })}
          </RowGroup>
          <p className={rowStyles.footnote}>
            {t(
              "Svako mjesto traje 7, 14 ili 30 dana i plaća se Ahi kreditima. Uvijek nosi oznaku „Sponzorisano”. Ne daje oznaku provjere ni Halal oznaku.",
            )}
          </p>
        </>
      )}
    </div>
  );
}
