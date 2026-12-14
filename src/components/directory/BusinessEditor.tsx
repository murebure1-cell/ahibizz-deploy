"use client";

import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  addressAfterLocate,
  hasTypedAddress,
  initialLocationPoint,
  mapPointRefused,
} from "../../lib/business-location";
import {
  acceptSuggestion,
  type CategorySuggestion,
  suggestCategory,
  suggestionToShow,
} from "../../lib/category-suggestion";
import { categoryIcon } from "../../lib/home";
import { countryLabel, profileCountries } from "../../lib/people";
import { SubFoot } from "../account/SubScreen";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./directory.module.css";
import { LocationPicker } from "./LocationPicker";
import {
  PublishBar,
  PublishHead,
  PublishIntro,
  PublishMapNote,
  PublishPartIntro,
  publishStyles,
  type StepMove,
  stepIn,
} from "./PublishSteps";

export type CategoryOption = {
  id: string;
  name: string;
  slug?: string;
  parentId: string | null;
  vehicleRental?: boolean;
  accommodation?: boolean;
};
export function hasRentalCategory(categories: CategoryOption[], root: string, sub?: string | null) {
  return categories.some((c) => c.vehicleRental === true && (c.id === root || c.id === sub));
}
export function hasStayCategory(categories: CategoryOption[], root: string, sub?: string | null) {
  return categories.some((c) => c.accommodation === true && (c.id === root || c.id === sub));
}
export type BusinessFields = {
  bookingEnabled?: boolean;
  title: string;
  categoryId: string;
  subcategoryId: string | null;
  /** Up to two more subcategories of the same category (0089). */
  extraSubcategoryIds?: string[];
  description: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  websiteUrl: string | null;
  addressLine: string | null;
  city: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
};

/**
 * The data of a business. An existing business is edited in one form. A new one is entered in
 * three steps (its basic data, what it does, where it is) that save a draft; the photographs and
 * the preview follow in the manager once that draft exists. From the name and description the
 * form proposes a category ("Predložena kategorija"); it becomes the choice only when the owner
 * presses "Izaberi" (owner decision 2026-12-02).
 */
export function BusinessEditor({
  initial,
  categories,
  busy,
  onSave,
  onCancel,
  canPublish = false,
  currentStatus,
  bookingEnabled,
  onDirty,
  bare = false,
}: {
  initial?: Partial<BusinessFields>;
  categories: CategoryOption[];
  busy: boolean;
  onSave: (fields: BusinessFields, publish: boolean) => void;
  onCancel: () => void;
  canPublish?: boolean;
  currentStatus?: "draft" | "pending" | "published" | "archived";
  bookingEnabled?: boolean;
  onDirty?: () => void;
  /**
   * Inside a sub-screen (account/SubScreen) that already carries the title and the way back:
   * no heading of its own and no "Odustani", the save in the foot.
   */
  bare?: boolean;
}) {
  const { t, locale } = useI18n();
  const prefix = useId();
  const creating = !initial;
  const [step, setStepNow] = useState(1);
  // Steps 1 and 3 open their part with a screen of its own ("Korak 1", "Korak 2") first.
  const [intro, setIntro] = useState(creating);
  // Which way the last move went, so the step that comes slides in from that side.
  const [move, setMove] = useState<StepMove>();
  const setStep = (next: number, opening = false) => {
    setMove(next > step || (next === step && intro && !opening) ? "next" : "back");
    setStepNow(next);
    setIntro(opening);
  };
  const [problem, setProblem] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [category, setCategory] = useState(initial?.categoryId ?? "");
  // Up to three subcategories of the chosen category; the first is the main one (0089).
  const [picked, setPicked] = useState<string[]>(() =>
    [initial?.subcategoryId, ...(initial?.extraSubcategoryIds ?? [])].filter(
      (id): id is string => typeof id === "string" && id.length > 0,
    ),
  );
  const subcategory = picked[0] ?? "";
  const setSubcategory = (id: string | null) => setPicked(id ? [id] : []);
  const togglePick = (id: string) =>
    setPicked((now) =>
      now.includes(id) ? now.filter((each) => each !== id) : now.length < 3 ? [...now, id] : now,
    );
  const [point, setPoint] = useState(() =>
    initialLocationPoint(initial?.latitude, initial?.longitude),
  );
  const [locationPending, setLocationPending] = useState(false);
  const [address, setAddress] = useState(initial?.addressLine ?? "");
  const [city, setCity] = useState(initial?.city ?? "");
  const [country, setCountry] = useState(initial?.countryCode ?? "");
  // The address found for the device's position while one was already typed: only offered.
  const [addressOffer, setAddressOffer] = useState<{
    addressLine: string;
    city: string | null;
    countryCode: string | null;
  } | null>(null);
  // The map did not load: the location step goes on with the typed address.
  const [mapDown, setMapDown] = useState(false);
  const knownBooking = bookingEnabled;
  const rentsCars =
    hasRentalCategory(categories, category) ||
    picked.some((id) => hasRentalCategory(categories, category, id));
  const offersStays =
    hasStayCategory(categories, category) ||
    picked.some((id) => hasStayCategory(categories, category, id));
  const [bookingChoice, setBookingChoice] = useState(knownBooking);
  const bookingDirty = useRef(false);
  useEffect(() => {
    if (knownBooking !== undefined && !bookingDirty.current) setBookingChoice(knownBooking);
  }, [knownBooking]);
  // A new step starts at its top, not where the previous one was left.
  useEffect(() => {
    if (!creating) return;
    if (step > 1 || !intro) form.current?.scrollIntoView({ block: "start" });
    form.current
      ?.querySelector<HTMLElement>(
        intro ? `[data-publish-part="${step}"] h2` : `[data-publish-step="${step}"] h2`,
      )
      ?.focus({ preventScroll: true });
  }, [creating, step, intro]);
  // Bosnian order (Č, Š and Ž after C, S and Z), whatever the database's collation.
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "bs");
  const roots = categories.filter((item) => item.parentId === null).sort(byName);
  const children = categories.filter((item) => item.parentId === category).sort(byName);
  const pair = creating ? publishStyles.pair : styles.twoColumns;
  const full = picked.length >= 3;
  const kindChips = (
    <>
      <legend>
        {t("Potkategorije")} · {t("izabrano {count} od 3", { count: picked.length })}
      </legend>
      <p className={publishStyles.kindsNote}>
        {t("Izaberi sve što radiš, najviše tri. Prva je glavna i piše na tvojoj kartici.")}
      </p>
      {children.map((item) => {
        const at = picked.indexOf(item.id);
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={at >= 0}
            disabled={at < 0 && full}
            onClick={() => {
              togglePick(item.id);
              onDirty?.();
            }}
          >
            {at === 0 && <Icon name="star" />}
            {t(item.name)}
          </button>
        );
      })}
      {full && (
        <p className={publishStyles.kindsNote}>{t("Imaš tri. Ukloni jednu da izabereš drugu.")}</p>
      )}
    </>
  );
  const kinds = useRef<HTMLFieldSetElement>(null);
  // The name and description the proposal is made from. The edit form proposes only after the
  // owner typed in them, so an existing choice is not questioned on opening.
  const [text, setText] = useState({
    title: initial?.title ?? "",
    description: initial?.description ?? "",
    typed: false,
  });
  const typing = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(typing.current), []);
  function readText() {
    const read = (name: string) =>
      (form.current?.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "";
    return { title: read("title"), description: read("description"), typed: true };
  }
  function noteTyping() {
    window.clearTimeout(typing.current);
    typing.current = window.setTimeout(() => setText(readText()), 250);
  }
  const proposal = useMemo(
    () => (creating || text.typed ? suggestCategory(text, categories) : null),
    [creating, text, categories],
  );
  const shown = suggestionToShow(proposal, { categoryId: category, subcategoryId: subcategory });
  function choose(suggestion: CategorySuggestion) {
    const chosen = acceptSuggestion(suggestion);
    setCategory(chosen.categoryId);
    setSubcategory(chosen.subcategoryId);
    setProblem("");
    onDirty?.();
    // The card leaves once accepted, and its button with it: show the owner what is now chosen
    // and put the keyboard focus there, not back at the top of the page.
    window.requestAnimationFrame(() => {
      const target = creating
        ? (kinds.current ??
          form.current?.querySelector<HTMLElement>(`[data-category-tile="${chosen.categoryId}"]`))
        : document.getElementById(`${prefix}-${chosen.subcategoryId ? "subcategory" : "category"}`);
      target?.scrollIntoView({ block: "nearest" });
      target?.focus({ preventScroll: true });
    });
  }
  function forward() {
    setProblem("");
    if (intro) {
      setStep(step);
      return;
    }
    if (step === 1) {
      const fields = form.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        '[data-step="1"] :is(input, textarea)',
      );
      for (const field of fields ?? []) if (!field.reportValidity()) return;
      setText(readText());
    }
    if (step === 2 && !category) {
      setProblem(t("Izaberi kategoriju."));
      return;
    }
    setStep(step + 1, step + 1 === 3);
  }
  function backward() {
    setProblem("");
    // The first step goes back to its opening screen; the place step's opening screen to step 2.
    if (intro) setStep(step - 1);
    else setStep(step, step === 1 || step === 3);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locationPending) return;
    // Enter in a field of an earlier step moves on; only the last step saves.
    if (creating && (step < 3 || intro)) {
      forward();
      return;
    }
    const data = new FormData(event.currentTarget);
    const read = (name: string) => String(data.get(name) ?? "").trim();
    const optional = (name: string) => read(name) || null;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const publishing = canPublish && submitter?.value !== "draft";
    // A new business leaves the location step only with a point. An existing one is checked as
    // the server checks it: publishing needs a point, and one in review or published keeps it.
    const from = creating ? "draft" : (currentStatus ?? "draft");
    if (
      mapPointRefused({
        from,
        to: creating ? "pending" : publishing ? "published" : from,
        before: {
          latitude: initial?.latitude ?? null,
          longitude: initial?.longitude ?? null,
          addressLine: initial?.addressLine,
        },
        next: {
          latitude: point?.latitude ?? null,
          longitude: point?.longitude ?? null,
          addressLine: address,
        },
      })
    ) {
      setProblem(
        creating || (from === "pending" && !publishing && initial?.latitude === null)
          ? t("Označi mjesto na mapi ili upiši adresu.")
          : t("Označi mjesto na mapi."),
      );
      return;
    }
    setProblem("");
    onSave(
      {
        title: read("title"),
        categoryId: category,
        subcategoryId: picked[0] ?? null,
        extraSubcategoryIds: picked.slice(1),
        description: optional("description"),
        contactEmail: optional("contactEmail"),
        contactPhone: optional("contactPhone"),
        websiteUrl: optional("websiteUrl"),
        addressLine: address.trim() || null,
        city: city.trim() || null,
        countryCode: country || null,
        latitude: point?.latitude ?? null,
        longitude: point?.longitude ?? null,
        ...(!rentsCars && !offersStays && knownBooking !== undefined && bookingChoice !== undefined
          ? { bookingEnabled: bookingChoice }
          : {}),
      },
      publishing,
    );
  }

  const titleField = (
    <label htmlFor={`${prefix}-title`}>
      {t("Naziv djelatnosti")}
      <input
        id={`${prefix}-title`}
        name="title"
        defaultValue={initial?.title ?? ""}
        onInput={noteTyping}
        maxLength={120}
        required
        placeholder={t("Kako se zove tvoja djelatnost?")}
      />
    </label>
  );
  const descriptionField = (
    <label htmlFor={`${prefix}-description`}>
      {t("Opis")}
      <textarea
        id={`${prefix}-description`}
        name="description"
        onInput={noteTyping}
        rows={4}
        defaultValue={initial?.description ?? ""}
        maxLength={4000}
        placeholder={t("Ukratko opiši šta nudiš.")}
      />
    </label>
  );
  const contactFields = (
    <div className={pair}>
      <label htmlFor={`${prefix}-phone`}>
        {t("Telefon")}
        <input
          id={`${prefix}-phone`}
          name="contactPhone"
          type="tel"
          autoComplete="tel"
          defaultValue={initial?.contactPhone ?? ""}
          maxLength={40}
          // The server's rule: digits, spaces and ( ) / . - after an optional +, as in 061/123-456.
          pattern="[+0-9][0-9 \(\)\/.\-]{3,39}"
          title={t("Upiši samo brojeve, npr. 061 123 456.")}
          placeholder="+387…"
        />
      </label>
      <label htmlFor={`${prefix}-email`}>
        {t("Email")}
        <input
          id={`${prefix}-email`}
          name="contactEmail"
          type="email"
          autoComplete="email"
          defaultValue={initial?.contactEmail ?? ""}
          maxLength={254}
          placeholder="kontakt@…"
        />
      </label>
    </div>
  );
  const websiteField = (
    <label htmlFor={`${prefix}-website`}>
      {t("Web stranica")}
      <input
        id={`${prefix}-website`}
        name="websiteUrl"
        type="url"
        pattern="https://.*"
        defaultValue={initial?.websiteUrl ?? ""}
        maxLength={1000}
        placeholder="https://…"
      />
    </label>
  );
  const placeFields = (
    <>
      <LocationPicker
        value={point}
        disabled={busy}
        framed={creating}
        country={country || null}
        onPending={setLocationPending}
        onMapUnavailable={setMapDown}
        onChange={(selection) => {
          onDirty?.();
          setPoint(selection.point);
          if (selection.point) setProblem("");
          setAddressOffer(null);
          if (!selection.address) return;
          // A position never overwrites a typed address; the found one is offered instead.
          const placed = addressAfterLocate(
            selection.source === "point" ? address : "",
            selection.address.addressLine,
          );
          if (selection.source === "point" && address.trim()) {
            if (placed.offer)
              setAddressOffer({
                addressLine: placed.offer,
                city: selection.address.city,
                countryCode: selection.address.countryCode,
              });
            return;
          }
          setAddress(placed.address);
          setCity(selection.address.city ?? "");
          setCountry(selection.address.countryCode ?? "");
        }}
      />
      {/* Editing, the address is a grouped card of field rows (iPhone look, canvas "Lokacija"). */}
      <fieldset
        disabled={locationPending}
        className={creating ? publishStyles.fields : styles.placeCard}
      >
        <label htmlFor={`${prefix}-address`}>
          {t("Adresa")}
          <input
            id={`${prefix}-address`}
            name="addressLine"
            autoComplete="street-address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            maxLength={200}
          />
        </label>
        {addressOffer && (
          <button
            type="button"
            className={publishStyles.offer}
            onClick={() => {
              setAddress(addressOffer.addressLine);
              if (addressOffer.city) setCity(addressOffer.city);
              if (addressOffer.countryCode) setCountry(addressOffer.countryCode);
              setAddressOffer(null);
              onDirty?.();
            }}
          >
            {t("Zamijeni adresu: {address}", { address: addressOffer.addressLine })}
          </button>
        )}
        <div className={pair}>
          <label htmlFor={`${prefix}-city`}>
            {t("Grad")}
            <input
              id={`${prefix}-city`}
              name="city"
              autoComplete="address-level2"
              value={city}
              onChange={(event) => setCity(event.target.value)}
              maxLength={100}
            />
          </label>
          <label htmlFor={`${prefix}-country`}>
            {t("Država")}
            <select
              id={`${prefix}-country`}
              name="countryCode"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
            >
              <option value="">{t("Izaberi državu")}</option>
              {profileCountries.map(([code]) => (
                <option key={code} value={code}>
                  {countryLabel(code, locale)}
                </option>
              ))}
              {country && !profileCountries.some(([code]) => code === country) && (
                <option value={country}>{country}</option>
              )}
            </select>
          </label>
        </div>
      </fieldset>
    </>
  );
  const afterSaving = (
    <>
      {rentsCars && creating && (
        <p className={creating ? publishStyles.note : undefined}>
          {t(
            "Nakon spremanja djelatnosti u odjeljku Automobili dodaješ vozila, koliko dozvoljava tvoja članarina, i uključuješ online najam.",
          )}
        </p>
      )}
      {offersStays && creating && (
        <p className={creating ? publishStyles.note : undefined}>
          {t(
            "Nakon spremanja djelatnosti u odjeljku Sobe i apartmani dodaješ smještajne jedinice, koliko dozvoljava tvoja članarina.",
          )}
        </p>
      )}
    </>
  );
  const bookingToggle = !rentsCars && !offersStays && knownBooking !== undefined && (
    <>
      <label htmlFor={`${prefix}-booking`} className={creating ? publishStyles.check : undefined}>
        <span style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44 }}>
          <input
            id={`${prefix}-booking`}
            type="checkbox"
            style={{ width: 18, height: 18, minHeight: 18, padding: 0, flexShrink: 0 }}
            checked={bookingChoice ?? knownBooking}
            onChange={(event) => {
              bookingDirty.current = event.target.checked !== knownBooking;
              setBookingChoice(event.target.checked);
            }}
          />{" "}
          {t("Omogući online booking")}
        </span>
      </label>
      <p className={creating ? publishStyles.note : undefined}>
        {t("Usluge i raspored postavljaš u svom kalendaru.")}
      </p>
    </>
  );

  // The live region is always there, so a screen reader hears a proposal when it appears.
  const suggestionCard = (sheet: Readonly<Record<string, string>>) => {
    const main = shown && categories.find((item) => item.id === shown.categoryId);
    const sub = shown?.subcategoryId
      ? categories.find((item) => item.id === shown.subcategoryId)
      : null;
    return (
      <div aria-live="polite">
        {shown && main && (
          <div className={sheet.suggestion}>
            <div className={sheet.suggestionText}>
              <span className={sheet.suggestionLabel}>{t("Predložena kategorija")}</span>
              <strong id={`${prefix}-suggestion`} className={sheet.suggestionName}>
                {t(main.name)}
                {sub && <> › {t(sub.name)}</>}
              </strong>
              <small className={sheet.suggestionNote}>{t("Prema nazivu i opisu.")}</small>
            </div>
            <button
              type="button"
              aria-describedby={`${prefix}-suggestion`}
              onClick={() => choose(shown)}
            >
              {t("Izaberi")}
            </button>
          </div>
        )}
      </div>
    );
  };

  if (creating)
    return (
      <form
        ref={form}
        onSubmit={submit}
        onChange={onDirty}
        className={`${publishStyles.flow} ${publishStyles.form}`}
        aria-label={t("Podaci djelatnosti")}
        data-publish-flow=""
        data-hides-tab-bar=""
        noValidate={step < 3}
      >
        <fieldset disabled={busy}>
          <PublishHead step={step} onClose={onCancel} reviewed={!canPublish} />
          <div
            className={publishStyles.step}
            hidden={!(intro && step === 1)}
            data-publish-part="1"
            data-step-in={stepIn(intro && step === 1, move)}
          >
            <PublishPartIntro
              part={1}
              title={t("Reci nam šta radiš")}
              text={t(
                "Izaberi kategoriju i upiši osnovne podatke, da te ljudi pronađu u pretrazi.",
              )}
              photo="/foto/v4-boravak-fotelje.webp"
            />
          </div>
          <div
            className={publishStyles.step}
            hidden={intro || step !== 1}
            data-step="1"
            data-publish-step="1"
            data-step-in={stepIn(!intro && step === 1, move)}
          >
            <PublishIntro
              title={t("Kako se zove tvoja djelatnost?")}
              text={t("Ovo ljudi vide prvo, u pretrazi i na mapi.")}
            />
            <div className={publishStyles.fields}>
              {titleField}
              {descriptionField}
              {contactFields}
              {websiteField}
            </div>
          </div>
          <div
            className={publishStyles.step}
            hidden={step !== 2}
            data-publish-step="2"
            data-step-in={stepIn(step === 2, move)}
          >
            <PublishIntro
              title={t("Šta najbolje opisuje tvoju djelatnost?")}
              text={t("Po kategoriji te ljudi nalaze u pretrazi.")}
            />
            {suggestionCard(publishStyles)}
            <div className={publishStyles.tiles}>
              {roots.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-category-tile={item.id}
                  aria-pressed={category === item.id}
                  onClick={() => {
                    setCategory(item.id);
                    setSubcategory("");
                    setProblem("");
                    onDirty?.();
                    // Its subcategories appear under all the tiles; bring them into view.
                    window.requestAnimationFrame(() =>
                      kinds.current?.scrollIntoView({ block: "nearest" }),
                    );
                  }}
                >
                  <Icon name={categoryIcon(item.name)} />
                  <span>{t(item.name)}</span>
                  {category === item.id && <Icon name="check" />}
                </button>
              ))}
            </div>
            {children.length > 0 && (
              <fieldset ref={kinds} tabIndex={-1} className={publishStyles.kinds}>
                {kindChips}
              </fieldset>
            )}
          </div>
          <div
            className={publishStyles.step}
            hidden={!(intro && step === 3)}
            data-publish-part="3"
            data-step-in={stepIn(intro && step === 3, move)}
          >
            <PublishPartIntro
              part={2}
              title={t("Pokaži gdje si i kako izgledaš")}
              text={t("Upiši adresu, označi mjesto na mapi i dodaj slike.")}
              photo="/foto/v4-enterijer-sto.webp"
            />
          </div>
          <div
            className={publishStyles.step}
            hidden={intro || step !== 3}
            data-publish-step="3"
            data-step-in={stepIn(!intro && step === 3, move)}
          >
            <PublishIntro
              title={t("Gdje se nalazi djelatnost?")}
              text={t("Upiši adresu, pa provjeri mjesto na mapi.")}
            />
            {placeFields}
            {mapDown && !point && <PublishMapNote />}
            {afterSaving}
            {bookingToggle}
          </div>
          {problem && (
            <p role="alert" className={publishStyles.problem}>
              {problem}
            </p>
          )}
          <PublishBar step={step} intro={intro}>
            {(step > 1 || !intro) && (
              <button type="button" data-kind="back" onClick={backward}>
                {t("Nazad")}
              </button>
            )}
            {step < 3 || intro ? (
              <button type="button" onClick={forward}>
                {intro && step === 1 ? t("Počni") : t("Dalje")}
              </button>
            ) : (
              <>
                {canPublish && (
                  <button
                    type="submit"
                    name="intent"
                    value="publish"
                    data-kind="quiet"
                    disabled={locationPending}
                  >
                    {t("Sačuvaj i objavi")}
                  </button>
                )}
                <button type="submit" name="intent" value="draft" disabled={locationPending}>
                  {busy
                    ? t("Spremanje…")
                    : mapDown && !point && hasTypedAddress({ addressLine: address })
                      ? t("Nastavi s upisanom adresom")
                      : t("Dalje")}
                </button>
              </>
            )}
          </PublishBar>
        </fieldset>
      </form>
    );

  const saveButtons = (
    <>
      <button
        type="submit"
        name="intent"
        value="publish"
        className={styles.primary}
        disabled={locationPending}
      >
        {busy
          ? t("Spremanje…")
          : currentStatus === "published"
            ? canPublish
              ? t("Sačuvaj izmjene")
              : t("Pošalji izmjene na pregled")
            : canPublish
              ? t("Sačuvaj i objavi")
              : currentStatus === "pending"
                ? t("Sačuvaj izmjene")
                : t("Sačuvaj nacrt")}
      </button>
      {canPublish && currentStatus !== "published" && (
        <button
          type="submit"
          name="intent"
          value="draft"
          className={styles.secondary}
          disabled={locationPending}
        >
          {currentStatus === "pending" ? t("Sačuvaj izmjene") : t("Sačuvaj nacrt")}
        </button>
      )}
    </>
  );
  return (
    <form
      ref={form}
      onSubmit={submit}
      onChange={onDirty}
      className={bare ? `${styles.editor} ${publishStyles.bare}` : styles.editor}
      aria-label={t("Podaci djelatnosti")}
    >
      <fieldset disabled={busy}>
        {!bare && (
          <div className={styles.formHeading}>
            <span>
              <Icon name="shop" />
            </span>
            <div>
              <h2>{initial?.title ? t("Uredi djelatnost") : t("Predstavi svoju djelatnost.")}</h2>
            </div>
          </div>
        )}
        {titleField}
        <div className={styles.twoColumns}>
          <label htmlFor={`${prefix}-category`}>
            {t("Kategorija")}
            <select
              id={`${prefix}-category`}
              value={category}
              required
              onChange={(event) => {
                setCategory(event.target.value);
                setSubcategory("");
              }}
            >
              <option value="">{t("Izaberi kategoriju")}</option>
              {roots.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(item.name)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {children.length > 0 && (
          <fieldset id={`${prefix}-subcategory`} tabIndex={-1} className={publishStyles.kinds}>
            {kindChips}
          </fieldset>
        )}
        {descriptionField}
        {suggestionCard(styles)}
        <div className={styles.formDivider}>
          <Icon name="phone" />
          <h3>{t("Kontakt")}</h3>
        </div>
        {contactFields}
        {websiteField}
        <div className={styles.formDivider}>
          <Icon name="pin" />
          <h3>{t("Lokacija")}</h3>
        </div>
        {placeFields}
        {bookingToggle && (
          <div>
            <div className={styles.formDivider}>
              <Icon name="calendar" />
              <h3>{t("Termini")}</h3>
            </div>
            {bookingToggle}
          </div>
        )}
        {problem && (
          <p role="alert" className={styles.error}>
            {problem}
          </p>
        )}
        {bare ? (
          <SubFoot
            info={
              !canPublish && currentStatus === "published"
                ? t("Izmjene vidi administrator prije objave.")
                : undefined
            }
          >
            {saveButtons}
          </SubFoot>
        ) : (
          <div className={styles.formActions}>
            {saveButtons}
            <button type="button" className={styles.cancel} onClick={onCancel}>
              {t("Odustani")}
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
