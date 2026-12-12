"use client";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { BookingRequestError } from "../../lib/booking-client";
import { rentalTimes } from "../../lib/rental-request";
import {
  type CancelDays,
  cancelChoiceText,
  cancelDayChoices,
  cancelNoteLength,
  cancelRuleText,
  extraRulesLength,
  hasCancelRule,
  hasHouseRules,
  type PermissionRule,
  permissionChoiceLabels,
  permissionChoices,
  type SmokingRule,
  type StayRules,
  type StayRulesInput,
  smokingChoiceLabels,
  smokingChoices,
} from "../../lib/stay-rules";
import form from "../account/form.module.css";
import { useT } from "../i18n/LocaleProvider";
import { Row } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { houseRulesSummary } from "./StayRulesView";
import { stayError, writeStay } from "./stay-client";
import styles from "./stay-rules.module.css";

type Save = (input: StayRulesInput) => Promise<void>;

/** A list where the first choice is "not entered": the part is then not shown to guests. */
function Choice({
  name,
  label,
  value,
  children,
}: {
  name: string;
  label: string;
  value: string;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <label className={form.frame}>
      <span className={form.name}>{label}</span>
      <select name={name} defaultValue={value}>
        <option value="">{t("Nije upisano")}</option>
        {children}
      </select>
    </label>
  );
}

function Hour({ name, label, value }: { name: string; label: string; value: string | null }) {
  return (
    <Choice name={name} label={label} value={value ?? ""}>
      {rentalTimes(value ?? undefined).map((time) => (
        <option key={time} value={time}>
          {time}
        </option>
      ))}
    </Choice>
  );
}

/** The business's own words, with how much of the length is used. */
function OwnWords({
  name,
  label,
  value,
  max,
  rows,
  disabled,
}: {
  name: string;
  label: string;
  value: string | null;
  max: number;
  rows: number;
  disabled?: boolean;
}) {
  const [length, setLength] = useState(Array.from(value ?? "").length);
  return (
    <div>
      <label className={form.frame}>
        <span className={form.name}>{label}</span>
        <textarea
          name={name}
          rows={rows}
          maxLength={max}
          dir="auto"
          defaultValue={value ?? ""}
          disabled={disabled}
          onChange={(event) => setLength(Array.from(event.currentTarget.value).length)}
        />
      </label>
      <p className={styles.count} aria-hidden="true">
        {length} / {max}
      </p>
    </div>
  );
}

function useSaving(save: Save) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const working = useRef(false);
  async function run(input: StayRulesInput) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      await save(input);
    } catch (failure) {
      setError(
        failure instanceof BookingRequestError && failure.code === "VERSION_CONFLICT"
          ? t(
              "Pravila su u međuvremenu izmijenjena na drugom mjestu. Provjeri unos i sačuvaj ponovo.",
            )
          : t(stayError(failure)),
      );
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}

function CancellationForm({ rules, save }: { rules: StayRules | null; save: Save }) {
  const t = useT();
  const { busy, error, run, setError } = useSaving(save);
  const [days, setDays] = useState(
    rules?.cancelDays === null || rules?.cancelDays === undefined ? "" : String(rules.cancelDays),
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const cancelDays = days === "" ? null : (Number(days) as CancelDays);
    void run({
      part: "cancellation",
      expectedVersion: rules?.version ?? 0,
      cancelDays,
      // A note explains a chosen rule; without a rule it is not kept.
      cancelNote: cancelDays === null ? null : String(data.get("cancelNote") ?? "").trim() || null,
    });
  }
  return (
    <form
      className={styles.form}
      onSubmit={submit}
      onChange={() => setError("")}
      aria-label={t("Pravila otkazivanja")}
    >
      <fieldset className={`${form.fields} ${styles.fieldset}`} disabled={busy}>
        <label className={form.frame}>
          <span className={form.name}>{t("Do kada gost može otkazati")}</span>
          <select
            name="cancelDays"
            value={days}
            onChange={(event) => setDays(event.currentTarget.value)}
          >
            <option value="">{t("Nije upisano")}</option>
            {cancelDayChoices.map((choice) => (
              <option key={choice} value={choice}>
                {t(cancelChoiceText(choice), { count: choice })}
              </option>
            ))}
          </select>
        </label>
        <OwnWords
          name="cancelNote"
          label={t("Napomena gostima (opcionalno)")}
          value={rules?.cancelNote ?? null}
          max={cancelNoteLength}
          rows={3}
          disabled={days === ""}
        />
      </fieldset>
      <p className={form.note}>
        {t(
          "Ovo je tvoja izjava gostima. Aplikacija je prikazuje kao pravilo djelatnosti i ne provodi je sama: gost i dalje može otkazati u aplikaciji do dana dolaska.",
        )}
      </p>
      {error && (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button button-ink button-block" disabled={busy}>
        {busy ? t("Čuvanje…") : t("Sačuvaj")}
      </button>
    </form>
  );
}

function HouseForm({ rules, save }: { rules: StayRules | null; save: Save }) {
  const t = useT();
  const { busy, error, run, setError } = useSaving(save);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim() || null;
    const quietFrom = field("quietFrom");
    const quietUntil = field("quietUntil");
    if ((quietFrom === null) !== (quietUntil === null) || (quietFrom && quietFrom === quietUntil)) {
      setError(t("Za mir upiši i početak i kraj, dva različita sata."));
      return;
    }
    void run({
      part: "house",
      expectedVersion: rules?.version ?? 0,
      checkInFrom: field("checkInFrom"),
      checkOutUntil: field("checkOutUntil"),
      smoking: field("smoking") as SmokingRule | null,
      pets: field("pets") as PermissionRule | null,
      gatherings: field("gatherings") as PermissionRule | null,
      quietFrom,
      quietUntil,
      extraRules: field("extraRules"),
    });
  }
  const permission = (name: string, label: string, value: PermissionRule | null) => (
    <Choice name={name} label={label} value={value ?? ""}>
      {permissionChoices.map((choice) => (
        <option key={choice} value={choice}>
          {t(permissionChoiceLabels[choice])}
        </option>
      ))}
    </Choice>
  );
  return (
    <form
      className={styles.form}
      onSubmit={submit}
      onChange={() => setError("")}
      aria-label={t("Kućni red")}
    >
      <fieldset className={`${form.fields} ${styles.fieldset}`} disabled={busy}>
        <div className={form.pair}>
          <Hour name="checkInFrom" label={t("Prijava od")} value={rules?.checkInFrom ?? null} />
          <Hour name="checkOutUntil" label={t("Odjava do")} value={rules?.checkOutUntil ?? null} />
        </div>
        <Choice name="smoking" label={t("Pušenje")} value={rules?.smoking ?? ""}>
          {smokingChoices.map((choice) => (
            <option key={choice} value={choice}>
              {t(smokingChoiceLabels[choice])}
            </option>
          ))}
        </Choice>
        {permission("pets", t("Kućni ljubimci"), rules?.pets ?? null)}
        {permission("gatherings", t("Okupljanja i slavlja"), rules?.gatherings ?? null)}
        <div className={form.pair}>
          <Hour name="quietFrom" label={t("Mir od")} value={rules?.quietFrom ?? null} />
          <Hour name="quietUntil" label={t("Mir do")} value={rules?.quietUntil ?? null} />
        </div>
        <OwnWords
          name="extraRules"
          label={t("Dodatna pravila (opcionalno)")}
          value={rules?.extraRules ?? null}
          max={extraRulesLength}
          rows={4}
        />
      </fieldset>
      <p className={form.note}>
        {t(
          "Ništa nije obavezno: gost vidi samo ono što upišeš, uz napomenu da kućni red određuje djelatnost.",
        )}
      </p>
      {error && (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button button-ink button-block" disabled={busy}>
        {busy ? t("Čuvanje…") : t("Sačuvaj")}
      </button>
    </form>
  );
}

/**
 * The owner's rules for guests, beside the units (fifth version; Airbnb's host settings as the
 * model): a row for the house rules and a row for the rule of cancelling, each saying what is
 * entered and opening its form in a sheet. One set of rules holds for all units of the business.
 * They are the business's statements: the forms say that the app shows them as such and does not
 * carry them out.
 */
export function StayRulesEditor({
  businessId,
  actor,
  rules,
  saved,
}: {
  businessId: string;
  actor: string;
  rules: StayRules | null;
  /** The rules were saved: read the offer again. */
  saved: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState<"house" | "cancel" | null>(null);
  const save: Save = async (input) => {
    try {
      await writeStay(`rules/${businessId}`, actor, input);
    } catch (failure) {
      // Saved elsewhere since this form was opened: read what stands now, so the next press on
      // "Sačuvaj" goes against it. The form keeps what was typed and says what happened.
      if (failure instanceof BookingRequestError && failure.code === "VERSION_CONFLICT") saved();
      throw failure;
    }
    setOpen(null);
    saved();
  };
  return (
    <section
      className={styles.editor}
      aria-label={t("Pravila za goste")}
      data-design="stay-rules-editor"
    >
      <h3>{t("Pravila za goste")}</h3>
      <p className={styles.editorLead}>
        {t("Važe za sve jedinice ove djelatnosti. Gostima se prikazuju kao pravila djelatnosti.")}
      </p>
      <div className={styles.knowRows}>
        <Row
          icon="doc"
          title={t("Kućni red")}
          sub={hasHouseRules(rules) ? houseRulesSummary(rules, t) : t("Nije upisano")}
          onClick={() => setOpen("house")}
        />
        <Row
          icon="calendar"
          title={t("Pravila otkazivanja")}
          sub={
            hasCancelRule(rules)
              ? t(cancelRuleText(rules.cancelDays), { count: rules.cancelDays })
              : t("Nije upisano")
          }
          onClick={() => setOpen("cancel")}
        />
      </div>
      <Sheet
        open={open === "house"}
        onClose={() => setOpen(null)}
        title={t("Kućni red")}
        closeLabel={t("Zatvori")}
      >
        {open === "house" && <HouseForm rules={rules} save={save} />}
      </Sheet>
      <Sheet
        open={open === "cancel"}
        onClose={() => setOpen(null)}
        title={t("Pravila otkazivanja")}
        closeLabel={t("Zatvori")}
      >
        {open === "cancel" && <CancellationForm rules={rules} save={save} />}
      </Sheet>
    </section>
  );
}
