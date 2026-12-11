"use client";
import Link from "next/link";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type BookingEntry,
  type BookingSlot,
  bookingMoney,
  bookingShortDate,
  bookingStatusLabels,
  type PublicBookingConfiguration,
} from "../../lib/booking";
import {
  BookingRequestError,
  bookingAccountId,
  bookingActorRequest,
  bookingError,
  bookingRequest,
} from "../../lib/booking-client";
import { type BookingQuote, createBookingSubmission } from "../../lib/booking-submission";
import { addDays, dateKey } from "../../lib/booking-time";
import { homeDayLine } from "../../lib/display-date";
import { tokenMs } from "../../lib/motion-tokens";
import { createPublicBookingOffer } from "../../lib/public-booking-offer";
import { useOtherClock } from "../../lib/viewer-clock";
import { PayAtBusiness } from "../billing/BillingOffer";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { useOutgoing } from "../ui/outgoing";
import { useLeaving } from "../ui/presence";
import { SendLabel } from "../ui/SendLabel";
import { SuccessMark } from "../ui/SuccessMark";
import { Switch } from "../ui/Switch";
import { initials } from "./AppointmentCard";
import styles from "./booking-panel.module.css";
import { DayStrip } from "./DayStrip";

/** Arrow keys move the choice within a row of radio cards, as in a native radio group. */
function moveChoice(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const radios = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'),
  ];
  const at = radios.indexOf(document.activeElement as HTMLButtonElement);
  const next = radios[(at + step + radios.length) % radios.length];
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.click();
}

type Props = {
  businessId: string;
  configuration: PublicBookingConfiguration | null;
  preview?: boolean;
  request?: typeof bookingRequest;
  expectedAccountId?: string;
  /**
   * The visitor switched "Pogodnosti za sestre" on. It only shows the "Samo žensko osoblje"
   * switch; the server checks the request whatever this says. A preview shows it by default.
   */
  sisterBenefits?: boolean;
};

const staffCodes = ["BOOKING_STAFF_UNAVAILABLE", "BOOKING_STAFF_REQUIRED"];

export function PublicBooking(props: Props) {
  return (
    <BookingWorkspace
      key={`${props.businessId}:${props.expectedAccountId ?? "public"}`}
      {...props}
    />
  );
}

function BookingWorkspace({
  businessId,
  configuration: initialConfiguration,
  preview = false,
  request = bookingRequest,
  expectedAccountId,
  sisterBenefits,
}: Props) {
  const { t, locale } = useI18n();
  const [offers] = useState(() => createPublicBookingOffer(initialConfiguration));
  const [offer, setOffer] = useState(offers.applied),
    [changeNotice, setChangeNotice] = useState("");
  const configuration = offer.configuration;
  const prefix = useId(),
    [serviceId, setService] = useState(configuration?.services[0]?.id ?? ""),
    [date, setDate] = useState(() => dateKey(new Date(), configuration?.timezone ?? "UTC")),
    [slots, setSlots] = useState<BookingSlot[]>([]),
    [selection, setSelection] = useState(""),
    // "" is "Svejedno": nobody in particular.
    [staffId, setStaff] = useState(""),
    [womenOnly, setWomenOnly] = useState(false),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [error, setError] = useState(""),
    [login, setLogin] = useState(false),
    [done, setDone] = useState<BookingEntry | null>(null),
    [refresh, setRefresh] = useState(0);
  const revision = useRef(0),
    live = useRef(false),
    needsConfiguration = useRef(false),
    submitting = useRef(false),
    submissionActor = useRef<string | null>(expectedAccountId ?? null),
    submissionRequest = useRef<typeof bookingRequest | null>(null),
    readController = useRef<AbortController | null>(null),
    appliedOffer = useRef(offer),
    receipt = useRef(done),
    operation = useRef(createBookingSubmission(businessId));
  const api = useRef(request);
  api.current = request;
  receipt.current = done;
  const service = configuration?.services.find((item) => item.id === serviceId);
  const elsewhere = useOtherClock(configuration?.timezone);
  const today = dateKey(new Date(), configuration?.timezone ?? "UTC");
  const canBook = offer.available && configuration?.enabled && Boolean(service);
  // Everyone shares the one calendar, so the choice changes who is asked for, not the free times.
  const staff = configuration?.staff ?? [];
  const women = staff.filter((item) => item.woman);
  const benefits = sisterBenefits ?? preview;
  const offered = benefits && women.length > 0;
  const only = womenOnly && offered;
  const people = only ? women : staff;
  // A person removed since the choice simply stops being chosen.
  const person = people.find((item) => item.id === staffId);
  const needsPerson = only && !person;
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      revision.current++;
      readController.current?.abort();
    };
  }, []);
  const applyLatest = useCallback(() => {
    const next = offers.apply(
      submitting.current || operation.current.uncertain || receipt.current !== null,
    );
    if (next === appliedOffer.current) return;
    const previous = appliedOffer.current.configuration;
    appliedOffer.current = next;
    revision.current++;
    readController.current?.abort();
    needsConfiguration.current = false;
    setOffer(next);
    setSelection("");
    setSlots([]);
    setLoading(false);
    setError("");
    setLogin(false);
    setService((selected) =>
      next.configuration?.services.some((item) => item.id === selected)
        ? selected
        : (next.configuration?.services[0]?.id ?? ""),
    );
    if (next.configuration && previous?.timezone !== next.configuration.timezone)
      setDate(dateKey(new Date(), next.configuration.timezone));
    if (previous) setChangeNotice(t("Usluga ili raspored su izmijenjeni. Provjeri novi odabir."));
  }, [offers, t]);
  const receiveProps = useCallback(() => {
    if (!offers.receive(initialConfiguration)) return;
    revision.current++;
    readController.current?.abort();
    needsConfiguration.current = false;
    setLoading(false);
    applyLatest();
  }, [initialConfiguration, offers, applyLatest]);
  useEffect(() => {
    receiveProps();
  }, [receiveProps]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Settled command state releases a queued offer, never the operation or its original request.
  useEffect(() => {
    applyLatest();
  }, [busy, uncertain, done, applyLatest]);
  const refreshConfiguration = useCallback(
    async (current: number, offerRevision: number, signal: AbortSignal) => {
      const result = await request(`businesses/${businessId}`, { signal });
      if (
        !live.current ||
        signal.aborted ||
        current !== revision.current ||
        offerRevision !== offers.latest.revision
      )
        return;
      const next = result.booking as PublicBookingConfiguration;
      if (!next || !Number.isInteger(next.version) || !Array.isArray(next.services))
        throw new Error("invalid_booking_configuration");
      needsConfiguration.current = false;
      if (offers.receiveRead(next, offerRevision)) applyLatest();
      setChangeNotice(t("Usluga ili raspored su izmijenjeni. Provjeri novi odabir."));
    },
    [businessId, request, offers, applyLatest, t],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: The refresh counter deliberately repeats the same read after a user action.
  useEffect(() => {
    const current = ++revision.current,
      controller = new AbortController();
    readController.current = controller;
    const offerRevision = offers.latest.revision;
    const config = configuration;
    if (
      busy ||
      uncertain ||
      done ||
      !offer.available ||
      !config?.enabled ||
      !serviceId ||
      (preview && api.current === bookingRequest)
    )
      return;
    const configurationVersion = config.version;
    setLoading(true);
    setError("");
    setSelection("");
    setSlots([]);
    async function read() {
      try {
        if (needsConfiguration.current) {
          await refreshConfiguration(current, offerRevision, controller.signal);
          return;
        }
        const data = await request(
          `businesses/${businessId}/slots?${new URLSearchParams({ serviceId, date })}`,
          { signal: controller.signal },
        );
        if (!live.current || controller.signal.aborted || current !== revision.current) return;
        if (!Array.isArray(data.slots) || data.serviceId !== serviceId || data.date !== date)
          throw new Error("invalid_slots");
        if (data.configurationVersion !== configurationVersion) {
          needsConfiguration.current = true;
          await refreshConfiguration(current, offerRevision, controller.signal);
          return;
        }
        setSlots(data.slots);
      } catch (failure) {
        if (!live.current || controller.signal.aborted || current !== revision.current) return;
        if (
          failure instanceof BookingRequestError &&
          ["BOOKING_SERVICE_NOT_FOUND", "BOOKING_DISABLED"].includes(failure.code)
        ) {
          needsConfiguration.current = true;
          try {
            await refreshConfiguration(current, offerRevision, controller.signal);
          } catch (refreshFailure) {
            if (live.current && !controller.signal.aborted && current === revision.current)
              setError(t(bookingError(refreshFailure)));
          }
        } else {
          setError(t(bookingError(failure)));
        }
      } finally {
        if (live.current && current === revision.current) setLoading(false);
      }
    }
    void read();
    return () => {
      revision.current++;
      controller.abort();
      if (readController.current === controller) readController.current = null;
    };
  }, [
    businessId,
    configuration?.enabled,
    configuration?.version,
    offer.available,
    offer.revision,
    date,
    serviceId,
    refresh,
    preview,
    refreshConfiguration,
    request,
    busy,
    uncertain,
    done,
  ]);
  const selected = slots.find((item) => item.startsAt === selection);
  async function submit(retry = false) {
    // A parent refresh can arrive before its effect. Never dispatch from that older render.
    receiveProps();
    const quote: BookingQuote | null =
      selected && service && configuration && !needsPerson
        ? {
            serviceId,
            startsAt: selected.startsAt,
            configurationVersion: configuration.version,
            ...(person ? { staffId: person.id } : {}),
            ...(only && person?.woman ? { womenOnly: true as const } : {}),
          }
        : null;
    if (
      submitting.current ||
      (!retry && (uncertain || !quote || !offers.canDispatch(quote))) ||
      (retry && !operation.current.uncertain) ||
      (preview && api.current === bookingRequest)
    )
      return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setLogin(false);
    try {
      let entry: BookingEntry;
      if (!retry) {
        const transport = api.current;
        const offerRevision = offers.latest.revision;
        submissionActor.current =
          expectedAccountId ??
          (!preview && transport === bookingRequest ? await bookingAccountId() : null);
        if (!live.current) return;
        if (
          !quote ||
          api.current !== transport ||
          offerRevision !== offers.latest.revision ||
          !offers.canDispatch(quote)
        ) {
          setSelection("");
          setSlots([]);
          setChangeNotice(t("Usluga ili raspored su izmijenjeni. Provjeri novi odabir."));
          return;
        }
        submissionRequest.current = submissionActor.current
          ? bookingActorRequest(submissionActor.current, transport)
          : transport;
      }
      const transport = submissionRequest.current;
      if (!transport) throw new Error("missing_booking_request");
      if (retry) entry = await operation.current.retry(transport);
      else {
        if (!quote) return;
        entry = await operation.current.submit(quote, transport);
      }
      if (live.current) {
        receipt.current = entry;
        setDone(entry);
        setUncertain(false);
        setSelection("");
        setSlots([]);
        submissionRequest.current = null;
      }
    } catch (failure) {
      if (!live.current) return;
      setLogin(
        failure instanceof BookingRequestError &&
          ["AUTHENTICATION_REQUIRED", "ACCOUNT_IDENTITY_CHANGED"].includes(failure.code),
      );
      setError(t(bookingError(failure)));
      if (operation.current.uncertain) {
        setUncertain(true);
        setError(t("Slanje nije potvrđeno. Provjeri isti zahtjev ili otvori Moje termine."));
        return;
      }
      setUncertain(false);
      submissionRequest.current = null;
      if (
        failure instanceof BookingRequestError &&
        [
          "BOOKING_CONFIGURATION_CHANGED",
          "BOOKING_SERVICE_NOT_FOUND",
          "BOOKING_DISABLED",
          ...staffCodes,
        ].includes(failure.code)
      ) {
        if (staffCodes.includes(failure.code)) setStaff("");
        needsConfiguration.current = true;
        setSelection("");
        setSlots([]);
        setRefresh((value) => value + 1);
      }
      if (failure instanceof BookingRequestError && failure.code === "SLOT_UNAVAILABLE") {
        setRefresh((value) => value + 1);
      }
    } finally {
      submitting.current = false;
      if (live.current) setBusy(false);
    }
  }
  const leaving = useLeaving(Boolean(done));
  // Read once: getComputedStyle on every render of this busy component could force a style recalc.
  const fadeMs = useMemo(() => tokenMs("--motion-fast", 140), []);
  // The old day's times (or its "no times" note) fade out over --motion-fast before the new day's
  // times rise one after another (AnimKalendar ka-old, ka-s0..s5).
  const oldDay = useOutgoing(
    date,
    loading ? null : { slots, selection, empty: !error && slots.length === 0 },
    fadeMs,
  );
  if (!done && !busy && !uncertain && !canBook) return null;
  const zone = configuration?.timezone ?? "UTC";
  const clock = (value: string, timezone = zone) =>
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: timezone,
    }).format(new Date(value));
  const mine = preview ? "/pregled/prostor/nalog?odjeljak=termini" : "/nalog?odjeljak=termini";
  return (
    <section
      className={styles.panel}
      aria-label={t("Zakazivanje termina")}
      data-design="booking-panel"
      data-form-leaving={leaving || undefined}
      inert={leaving || undefined}
    >
      <header className={styles.head}>
        <h2>{t("Zakaži termin")}</h2>
        {preview && <p>{t("Proba bez stvarnog zakazivanja")}</p>}
      </header>
      {done && !leaving ? (
        <SuccessMark
          status
          focusTitle
          as="h3"
          className={styles.success}
          title={preview ? t("Zahtjev je sačuvan u pregledu.") : t("Zahtjev je poslan.")}
          summary={
            <>
              {/* As drawn on the sent screen (prototype v5): the request waits for the business,
                  never "Potvrđeno" before it says so; a later status is shown as it is. */}
              <p className={styles.doneName} dir="auto">
                {done.businessTitle}
              </p>
              <p>
                <span className={styles.waiting} data-status={done.status}>
                  <Icon name="clock" />
                  {done.status === "requested"
                    ? t("Čeka potvrdu djelatnosti")
                    : t(bookingStatusLabels[done.status])}
                </span>
              </p>
              <div className={styles.when}>
                <p className={styles.whenDay}>
                  {homeDayLine(new Date(done.startsAt), locale, done.timezone)}
                </p>
                <p className={styles.whenTime} dir="ltr">
                  {clock(done.startsAt, done.timezone)}
                </p>
                <p className={styles.whenWhat}>
                  <span dir="auto">{done.serviceName}</span> · {done.durationMinutes} min ·{" "}
                  {bookingMoney(done.priceMinor)}
                </p>
                {done.staffName && (
                  <p className={styles.whenWhat} dir="auto">
                    {t("Radi: {name}", { name: done.staffName })}
                    {done.womenOnly && ` · ${t("Samo žensko osoblje")}`}
                  </p>
                )}
              </div>
              {done.status === "requested" && (
                <p className={styles.whenNote}>
                  {t("Termin je zauzet za tebe dok ga {ime} ne potvrdi ili odbije.", {
                    ime: done.businessTitle,
                  })}
                </p>
              )}
            </>
          }
          actions={
            <>
              <div className={styles.doneLinks}>
                <Link href={mine}>
                  <span className={styles.doneIcon} aria-hidden="true">
                    <Icon name="calendar" />
                  </span>
                  <span>{t("Moji termini")}</span>
                  <Icon name="chevron" />
                </Link>
                {!preview && (
                  <Link href={`/djelatnosti/${businessId}/uputstva`}>
                    <span className={styles.doneIcon} aria-hidden="true">
                      <Icon name="route" />
                    </span>
                    <span>{t("Kako doći")}</span>
                    <Icon name="chevron" />
                  </Link>
                )}
              </div>
              <button
                type="button"
                className={styles.minor}
                onClick={() => {
                  setDone(null);
                  receipt.current = null;
                  applyLatest();
                  setRefresh((value) => value + 1);
                }}
              >
                {t("Izaberi drugi termin")}
              </button>
            </>
          }
        />
      ) : configuration && service ? (
        <>
          {changeNotice && (
            <p role="status" className={styles.note}>
              {changeNotice}
            </p>
          )}
          <div className={styles.group}>
            <div className={styles.groupHead}>
              <h3 id={`${prefix}-service`}>{t("Usluga")}</h3>
            </div>
            <div
              className={styles.choices}
              role="radiogroup"
              aria-labelledby={`${prefix}-service`}
              onKeyDown={moveChoice}
            >
              {configuration.services.map((item) => (
                // biome-ignore lint/a11y/useSemanticElements: a row of a card with a name and a price is more than a radio input's label can hold.
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  className={styles.choice}
                  aria-checked={item.id === serviceId}
                  disabled={busy || uncertain}
                  onClick={() => {
                    setService(item.id);
                    setLogin(false);
                    setChangeNotice("");
                  }}
                >
                  <span className={styles.choiceText}>
                    <span className={styles.choiceName} dir="auto">
                      {item.name}
                    </span>
                    <span>
                      {item.durationMinutes} min · {bookingMoney(item.priceMinor)}
                    </span>
                  </span>
                  <span className={styles.choiceMark} aria-hidden="true">
                    <Icon name="check" />
                  </span>
                </button>
              ))}
            </div>
          </div>
          {offered ? (
            <div className={styles.women}>
              <Icon name="sister" />
              <span className={styles.womenText}>
                <strong>{t("Samo žensko osoblje")}</strong>
                <span>{t("Nudimo ti termine samo kod žena.")}</span>
              </span>
              <Switch
                checked={womenOnly}
                label={t("Samo žensko osoblje")}
                disabled={busy || uncertain}
                onChange={(next) => {
                  setWomenOnly(next);
                  // One woman needs no question; more than one is the visitor's choice.
                  if (next && !women.some((item) => item.id === staffId))
                    setStaff(women.length === 1 ? (women[0]?.id ?? "") : "");
                  setLogin(false);
                  setError("");
                }}
              />
            </div>
          ) : (
            benefits &&
            womenOnly && (
              <p role="status" className={styles.note}>
                {t("Žensko osoblje trenutno nije dostupno.")}
              </p>
            )
          )}
          {staff.length > 0 && (
            <div className={styles.group}>
              <div className={styles.groupHead}>
                <h3 id={`${prefix}-staff`}>{t("Ko radi uslugu")}</h3>
              </div>
              <div
                className={styles.choices}
                role="radiogroup"
                aria-labelledby={`${prefix}-staff`}
                onKeyDown={moveChoice}
              >
                {!only && (
                  // biome-ignore lint/a11y/useSemanticElements: one of the rows of the card below, which hold more than a radio input's label can.
                  <button
                    type="button"
                    role="radio"
                    className={styles.choice}
                    aria-checked={!person}
                    disabled={busy || uncertain}
                    onClick={() => {
                      setStaff("");
                      setLogin(false);
                    }}
                  >
                    <span className={styles.choiceText}>
                      <span className={styles.choiceName}>{t("Svejedno")}</span>
                    </span>
                    <span className={styles.choiceMark} aria-hidden="true">
                      <Icon name="check" />
                    </span>
                  </button>
                )}
                {people.map((item) => (
                  // biome-ignore lint/a11y/useSemanticElements: a row with initials, a name, a role and a mark is more than a radio input's label can hold.
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    className={styles.choice}
                    aria-checked={item.id === person?.id}
                    disabled={busy || uncertain}
                    onClick={() => {
                      setStaff(item.id);
                      setLogin(false);
                      setError("");
                    }}
                  >
                    <span className={styles.person} aria-hidden="true">
                      {initials(item.name) || "?"}
                    </span>
                    <span className={styles.choiceText}>
                      <span className={styles.choiceName} dir="auto">
                        {item.name}
                      </span>
                      {(item.title || item.woman) && (
                        <span className={styles.personLine}>
                          {item.title && <span dir="auto">{item.title}</span>}
                          {item.woman && (
                            <span className={styles.woman}>
                              <Icon name="sister" />
                              {t("Žena")}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    <span className={styles.choiceMark} aria-hidden="true">
                      <Icon name="check" />
                    </span>
                  </button>
                ))}
              </div>
              {needsPerson && <p className={styles.note}>{t("Odaberi ko radi uslugu.")}</p>}
            </div>
          )}
          <DayStrip
            date={date}
            onChange={(next) => {
              setDate(next);
              setLogin(false);
            }}
            minDate={today}
            maxDate={addDays(today, 90)}
            disabled={busy || uncertain}
          />
          <div className={styles.group}>
            <div className={styles.groupHead}>
              <h3>{t("Vrijeme")}</h3>
              {elsewhere && <span>{configuration.timezone}</span>}
            </div>
            {oldDay ? (
              <div className={styles.dayLeaving} aria-hidden="true" inert>
                {oldDay.empty ? (
                  <p className={styles.note}>{t("Za ovaj dan nema slobodnih termina.")}</p>
                ) : (
                  <div className={styles.times}>
                    {oldDay.slots.map((slot) => (
                      <span
                        key={slot.startsAt}
                        className={styles.time}
                        data-chosen={oldDay.selection === slot.startsAt || undefined}
                      >
                        {clock(slot.startsAt)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : loading ? (
              <p role="status" className={styles.note}>
                {t("Provjeravam termine…")}
              </p>
            ) : !error && slots.length === 0 ? (
              <p className={styles.note}>{t("Za ovaj dan nema slobodnih termina.")}</p>
            ) : (
              <fieldset
                key={date}
                className={styles.times}
                aria-label={t("Odaberi slobodan termin")}
                data-stagger=""
              >
                {slots.map((slot) => (
                  <button
                    key={slot.startsAt}
                    type="button"
                    className={styles.time}
                    aria-pressed={selection === slot.startsAt}
                    data-design="booking-time"
                    disabled={busy || uncertain}
                    onClick={() => {
                      setSelection(slot.startsAt);
                      setError("");
                    }}
                  >
                    {clock(slot.startsAt)}
                  </button>
                ))}
              </fieldset>
            )}
          </div>
          {error && (
            <div role="alert" className={styles.error}>
              <p>{error}</p>
              <div className={styles.actions}>
                {uncertain && (
                  <button
                    type="button"
                    className={styles.minor}
                    disabled={busy}
                    onClick={() => void submit(true)}
                  >
                    {busy ? t("Provjera…") : t("Provjeri isti zahtjev")}
                  </button>
                )}
                {login ? (
                  <Link
                    className={styles.minor}
                    href={`/prijava?nastavi=${encodeURIComponent(`/djelatnosti/${businessId}#business-appointments`)}`}
                    target={uncertain ? "_blank" : undefined}
                    rel={uncertain ? "noopener" : undefined}
                  >
                    {t("Prijavi se")}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={styles.minor}
                    disabled={busy || uncertain}
                    onClick={() => setRefresh((value) => value + 1)}
                  >
                    {t("Osvježi termine")}
                  </button>
                )}
                <Link
                  className={styles.minor}
                  target={uncertain ? "_blank" : undefined}
                  rel={uncertain ? "noopener" : undefined}
                  href={mine}
                >
                  {t("Moji termini")}
                </Link>
              </div>
            </div>
          )}
          <dl className={styles.summary}>
            <div>
              <dt dir="auto">{service.name}</dt>
              <dd>{service.durationMinutes} min</dd>
            </div>
            {person && (
              <div>
                <dt>{t("Ko radi uslugu")}</dt>
                <dd dir="auto">{person.name}</dd>
              </div>
            )}
            {selected && (
              <div>
                <dt>{bookingShortDate(dateKey(new Date(selected.startsAt), zone), locale)}</dt>
                <dd>
                  {clock(selected.startsAt)}–{clock(selected.endsAt)}
                </dd>
              </div>
            )}
            <div className={styles.total}>
              <dt>{t("Ukupno")}</dt>
              <dd>{bookingMoney(service.priceMinor)}</dd>
            </div>
          </dl>
          <p className={styles.note}>
            {preview ? (
              t("Sve ostaje u ovom probnom pregledu.")
            ) : (
              <>
                <PayAtBusiness /> {t("Tvoje ime i email dijele se s vlasnikom radi dogovora.")}
              </>
            )}
          </p>
          <div className={styles.foot}>
            <button
              type="button"
              className={styles.send}
              disabled={busy || uncertain || loading || !selected || needsPerson}
              onClick={() => void submit()}
            >
              <SendLabel
                busy={busy}
                busyLabel={uncertain ? t("Provjera…") : t("Slanje…")}
                label={
                  preview
                    ? t("Pošalji zahtjev u pregledu")
                    : selected
                      ? t("Zatraži termin u {time}", { time: clock(selected.startsAt) })
                      : t("Zatraži termin")
                }
              />
            </button>
            {!preview && (
              <p className={styles.note}>
                {t("Zahtjev odmah zauzima termin. Vlasnik ga potvrđuje ili odbija.")}
              </p>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
