"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  type OfferKind,
  type OfferRepeat,
  type OwnOffer,
  offerBenefit,
  offerLimits,
  offerRepeatLabel,
} from "../../lib/offers";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./akcije.module.css";

const errorText: Record<string, string> = {
  OFFER_LIMIT_REACHED: msg(
    "Tvoja članarina dozvoljava još jednu aktivnu akciju tek kad neka završi.",
  ),
  OFFER_BUSINESS_NOT_PUBLISHED: msg("Akciju može objaviti samo objavljena djelatnost."),
  OFFER_STARTS_IN_PAST: msg("Akcija ne može početi u prošlosti."),
  OFFER_TOO_LONG: msg("Akcija traje najviše 30 dana."),
};
const fieldsText = msg("Provjeri polja: naslov, popust i datume.");

function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The owner's offers of one business and a new one (canvas: Akcija-nova). */
export function AkcijaEditor({
  accountId,
  businessId,
  businessTitle,
  published,
  offers,
  limit,
  today,
}: {
  accountId: string;
  businessId: string;
  businessTitle: string;
  published: boolean;
  offers: OwnOffer[];
  limit: number;
  today: string;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const running = offers.filter((offer) => offer.state !== "ended").length;
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<OfferKind>("percent");
  const [amount, setAmount] = useState("10");
  const [gift, setGift] = useState("");
  const [terms, setTerms] = useState("");
  const [repeat, setRepeat] = useState<OfferRepeat>("once");
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(addDays(today, 14));
  const [maxTotal, setMaxTotal] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Ending is asked on the screen itself, never in a browser dialog.
  const [ending, setEnding] = useState<string | null>(null);

  async function send(path: string, body: unknown) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    return { ok: response.ok, code: String(result.code ?? "") };
  }

  async function publish() {
    const number = Number(amount.replace(",", "."));
    const value =
      kind === "percent" ? Math.round(number) : kind === "amount" ? Math.round(number * 100) : null;
    if (kind !== "gift" && !Number.isFinite(number)) {
      setMessage({ ok: false, text: t("Upiši popust kao broj.") });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await send(`/api/offers/businesses/${businessId}`, {
        title,
        kind,
        value,
        gift: kind === "gift" ? gift : null,
        terms: terms || null,
        repeat,
        startsOn,
        endsOn,
        maxTotal: maxTotal ? Number(maxTotal) : null,
      });
      if (!result.ok) {
        setMessage({
          ok: false,
          text: t(errorText[result.code] ?? fieldsText),
        });
        return;
      }
      setOpen(false);
      setTitle("");
      setTerms("");
      setGift("");
      setMessage({ ok: true, text: t("Akcija je objavljena.") });
      router.refresh();
    } catch {
      setMessage({ ok: false, text: t("Nije sačuvano. Pokušaj ponovo.") });
    } finally {
      setBusy(false);
    }
  }

  async function end(offer: OwnOffer) {
    setEnding(null);
    const result = await send(`/api/offers/${offer.id}/end`, {}).catch(() => ({ ok: false }));
    if (!result.ok) setMessage({ ok: false, text: t("Nije sačuvano. Pokušaj ponovo.") });
    router.refresh();
  }

  const stateLabel = { live: t("Traje"), upcoming: t("Uskoro"), ended: t("Završena") };

  return (
    <div className={styles.screen}>
      {published && (
        <Link
          className={`${styles.secondary} ${styles.kasa}`}
          href={`/nalog/akcije/kasa?djelatnost=${businessId}`}
          prefetch={false}
        >
          <Icon name="qr" /> {t("Popust na kasi")}
        </Link>
      )}
      <section className={styles.block} aria-label={t("Akcije")}>
        <h2>{businessTitle}</h2>
        {offers.length === 0 ? (
          <div className={styles.card}>
            <p className={styles.empty}>
              {t("Još nemaš akcija. Kupci ih vide na tvojoj stranici i u listi Akcije.")}
            </p>
          </div>
        ) : (
          <div className={styles.card}>
            {offers.map((offer) => (
              <article key={offer.id} className={styles.offer}>
                <div className={styles.offerHead}>
                  <strong>{offer.title}</strong>
                  <span className={styles.state} data-state={offer.state}>
                    {stateLabel[offer.state]}
                  </span>
                </div>
                <p className={styles.meta}>
                  {offerBenefit(offer, t, locale)} · {t(offerRepeatLabel[offer.repeat])}
                </p>
                <p className={styles.meta}>
                  {localDate(`${offer.startsOn}T12:00:00Z`, locale)} –{" "}
                  {localDate(`${offer.endsOn}T12:00:00Z`, locale)} ·{" "}
                  {t("Iskorišteno {uses}, danas {today}", {
                    uses: offer.uses,
                    today: offer.usesToday,
                  })}
                </p>
                {offer.state !== "ended" && ending === offer.id ? (
                  <div className={styles.actions}>
                    <p className={styles.meta}>
                      {t("Završiti akciju „{title}”? Ne može se ponovo pokrenuti.", {
                        title: offer.title,
                      })}
                    </p>
                    <button type="button" className={styles.danger} onClick={() => void end(offer)}>
                      {t("Završi akciju")}
                    </button>
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={() => setEnding(null)}
                    >
                      {t("Odustani")}
                    </button>
                  </div>
                ) : (
                  offer.state !== "ended" && (
                    <div className={styles.actions}>
                      {offer.state === "live" && (
                        <Link
                          className={styles.secondary}
                          href={`/nalog/akcije/pult?akcija=${offer.id}`}
                          prefetch={false}
                        >
                          <Icon name="qr" /> {t("Kod na pultu")}
                        </Link>
                      )}
                      <button
                        type="button"
                        className={styles.danger}
                        onClick={() => setEnding(offer.id)}
                      >
                        {t("Završi akciju")}
                      </button>
                    </div>
                  )
                )}
              </article>
            ))}
          </div>
        )}
        <p className={styles.hint}>
          {t("Aktivne akcije: {running} od {limit}.", { running, limit })}
        </p>
      </section>

      {!published ? (
        <p className={styles.hint}>{t("Akciju može objaviti samo objavljena djelatnost.")}</p>
      ) : running >= limit ? (
        <p className={styles.hint}>
          {t("Tvoja članarina dozvoljava još jednu aktivnu akciju tek kad neka završi.")}
        </p>
      ) : !open ? (
        <button type="button" className={styles.primary} onClick={() => setOpen(true)}>
          <Icon name="plus" /> {t("Nova akcija")}
        </button>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void publish();
          }}
        >
          <section className={styles.block}>
            <h2>{t("Nova akcija")}</h2>
            <div className={styles.card}>
              <div className={styles.field}>
                <label htmlFor="offer-title">{t("Naslov")}</label>
                <input
                  id="offer-title"
                  required
                  minLength={2}
                  maxLength={offerLimits.title}
                  placeholder={t("npr. Popust uz AhiBizz")}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </div>
            </div>
          </section>

          <section className={styles.block}>
            <h2>{t("Popust")}</h2>
            <div className={styles.card}>
              <div className={styles.segmentsWrap}>
                <fieldset className={styles.segments}>
                  <legend className={styles.hidden}>{t("Vrsta popusta")}</legend>
                  {(
                    [
                      ["percent", t("Postotak")],
                      ["amount", t("Iznos u KM")],
                      ["gift", t("Poklon")],
                    ] as const
                  ).map(([value, label]) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="offer-kind"
                        value={value}
                        checked={kind === value}
                        onChange={() => {
                          setKind(value);
                          setAmount(value === "percent" ? "10" : value === "amount" ? "5" : "");
                        }}
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
              </div>
              {kind === "gift" ? (
                <div className={styles.field}>
                  <label htmlFor="offer-gift">{t("Poklon")}</label>
                  <input
                    id="offer-gift"
                    required
                    minLength={2}
                    maxLength={offerLimits.gift}
                    placeholder={t("npr. kafa uz doručak")}
                    value={gift}
                    onChange={(event) => setGift(event.target.value)}
                  />
                </div>
              ) : (
                <div className={styles.field}>
                  <label htmlFor="offer-value">
                    {kind === "percent" ? t("Popust 5 do 50%") : t("Popust u KM")}
                  </label>
                  <input
                    id="offer-value"
                    required
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </div>
              )}
              <div className={styles.field}>
                <label htmlFor="offer-terms">{t("Uslovi")}</label>
                <textarea
                  id="offer-terms"
                  maxLength={offerLimits.terms}
                  placeholder={t("npr. Ne važi uz dnevni meni.")}
                  value={terms}
                  onChange={(event) => setTerms(event.target.value)}
                />
              </div>
            </div>
          </section>

          <section className={styles.block}>
            <h2>{t("Koliko puta")}</h2>
            <div className={styles.card}>
              <div className={styles.segmentsWrap}>
                <fieldset className={styles.segments}>
                  <legend className={styles.hidden}>{t("Koliko puta")}</legend>
                  {(
                    [
                      ["once", t("Jednom po osobi")],
                      ["daily", t("Dnevno")],
                      ["weekly", t("Sedmično")],
                    ] as const
                  ).map(([value, label]) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="offer-repeat"
                        value={value}
                        checked={repeat === value}
                        onChange={() => setRepeat(value)}
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
              </div>
              <div className={styles.field}>
                <label htmlFor="offer-max">{t("Ukupno najviše")}</label>
                <input
                  id="offer-max"
                  inputMode="numeric"
                  placeholder={t("bez ograničenja")}
                  value={maxTotal}
                  onChange={(event) => setMaxTotal(event.target.value.replace(/\D/g, ""))}
                />
              </div>
            </div>
          </section>

          <section className={styles.block}>
            <h2>{t("Traje")}</h2>
            <div className={styles.card}>
              <div className={styles.field}>
                <label htmlFor="offer-from">{t("Od")}</label>
                <input
                  id="offer-from"
                  type="date"
                  required
                  min={today}
                  value={startsOn}
                  onChange={(event) => setStartsOn(event.target.value)}
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="offer-to">{t("Do")}</label>
                <input
                  id="offer-to"
                  type="date"
                  required
                  min={startsOn}
                  max={addDays(startsOn || today, offerLimits.days)}
                  value={endsOn}
                  onChange={(event) => setEndsOn(event.target.value)}
                />
              </div>
            </div>
            <p className={styles.hint}>
              {t(
                "Najviše 30 dana. Poslije prvog iskorištenja akcija se ne mijenja, samo završava.",
              )}
            </p>
          </section>

          {message && !message.ok && (
            <p className={styles.error} role="alert">
              {message.text}
            </p>
          )}
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? t("Trenutak…") : t("Objavi")}
          </button>
          <button type="button" className={styles.danger} onClick={() => setOpen(false)}>
            {t("Odustani")}
          </button>
        </form>
      )}
      {message && (message.ok || !open) && (
        <p className={message.ok ? styles.ok : styles.error} role={message.ok ? "status" : "alert"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
