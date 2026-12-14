"use client";

import Link from "next/link";
import {
  type FormEvent,
  type InputHTMLAttributes,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  type InvestmentAmountId,
  type InvestmentModelId,
  type InvestorField,
  investmentAmounts,
  investmentModels,
  investmentPage,
  investmentPaths,
  investmentScreen,
  investorFieldErrors,
  investorFields,
  investorLimits,
  readInvestorApplication,
} from "../../lib/investment";
import { useT } from "../i18n/LocaleProvider";
import { rich } from "../i18n/Rich";
import { useLeaving } from "../ui/presence";
import { SendLabel } from "../ui/SendLabel";
import { SuccessMark } from "../ui/SuccessMark";
import styles from "./investment.module.css";
import { WebIcon } from "./web-icons";

type Problems = Partial<Record<InvestorField, true>>;
type State = "idle" | "sending" | "sent";

/**
 * The investor's application, as the fifth version draws it (prototype "Web i ulaz", investment):
 * four answers, the rough amount (one), the models (any,
 * at least one) and the consent to be contacted. It is checked here before it is sent and again
 * on the server. A refused answer is said under its field and read out, and the first one takes
 * the focus. Once it is sent the form gives way to "Prijava je poslana.", which takes the focus
 * so a screen reader says it. Nothing is paid or signed here.
 */
export function InvestorForm() {
  const t = useT();
  const id = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [town, setTown] = useState("");
  const [amount, setAmount] = useState<InvestmentAmountId | "">("");
  const [models, setModels] = useState<InvestmentModelId[]>([]);
  const [consent, setConsent] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [failure, setFailure] = useState("");
  const [state, setState] = useState<State>("idle");
  const form = useRef<HTMLFormElement>(null);
  const focusFirst = useRef(false);
  // The form fades for a moment before "Prijava je poslana." takes its place and the focus.
  const leaving = useLeaving(state === "sent");
  // After a refusal the first refused field takes the focus, once its message is on the page.
  useEffect(() => {
    if (!focusFirst.current) return;
    focusFirst.current = false;
    form.current
      ?.querySelector<HTMLElement>("[aria-invalid='true'], [data-invalid] input")
      ?.focus();
  });

  const refuse = (fields: readonly InvestorField[]) => {
    setProblems(Object.fromEntries(fields.map((field) => [field, true])));
    focusFirst.current = fields.length > 0;
  };
  const clear = (field: InvestorField) =>
    setProblems((current) => {
      if (!current[field]) return current;
      const { [field]: _gone, ...rest } = current;
      return rest;
    });

  async function send(event: FormEvent) {
    event.preventDefault();
    if (state !== "idle") return;
    setFailure("");
    const payload = { name, email, phone, town, amount, models, consent };
    const read = readInvestorApplication(payload);
    if (!read.ok) return refuse(read.fields);
    setProblems({});
    setState("sending");
    try {
      const response = await fetch(investmentPaths.api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...read.value, consent: true }),
        credentials: "same-origin",
        cache: "no-store",
      });
      const body: unknown = await response.json().catch(() => null);
      const answer = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
      if (response.ok && answer.sent === true) return setState("sent");
      setState("idle");
      if (response.status === 422 && Array.isArray(answer.fields)) {
        const fields = investorFields.filter((field) =>
          (answer.fields as unknown[]).includes(field),
        ) as InvestorField[];
        if (fields.length) return refuse(fields);
      }
      setFailure(
        response.status !== 429
          ? t("Zahtjev nije uspio. Pokušaj ponovo.")
          : answer.code === "APPLICATIONS_FULL"
            ? t(investmentPage.full)
            : t("Pokušaj ponovo za nekoliko minuta."),
      );
    } catch {
      setState("idle");
      setFailure(t("Zahtjev nije uspio. Pokušaj ponovo."));
    }
  }

  if (state === "sent" && !leaving)
    return (
      <SuccessMark
        status
        focusTitle
        as="h3"
        className={styles.sent}
        title={t(investmentPage.sent)}
        summary={<span className={styles.later}>{t(investmentScreen.later)}</span>}
      >
        {t(investmentPage.sentText)}
      </SuccessMark>
    );

  const error = (field: InvestorField) =>
    problems[field] ? (
      <p className={styles.error} id={`${id}-${field}-greska`} role="alert">
        <WebIcon name="warning" size={18} />
        <span>{t(investorFieldErrors[field])}</span>
      </p>
    ) : null;
  const described = (field: InvestorField) =>
    problems[field] ? `${id}-${field}-greska` : undefined;
  const sending = state === "sending";
  // The label floats inside the field (prototype polje); the message stands under the field, not
  // inside its label, so it is not read as part of the name. A field with an example written in
  // it keeps its label raised.
  const text = (
    field: "name" | "email" | "phone" | "town",
    label: string,
    value: string,
    set: (value: string) => void,
    props: InputHTMLAttributes<HTMLInputElement>,
  ) => (
    <div>
      <div
        className={styles.field}
        data-raised={props.placeholder ? "" : undefined}
        data-invalid={problems[field] ? "" : undefined}
      >
        <input
          placeholder=" "
          {...props}
          id={`${id}-${field}`}
          name={field}
          required
          maxLength={investorLimits[field]}
          value={value}
          aria-invalid={problems[field] ? true : undefined}
          aria-describedby={described(field)}
          onChange={(event) => {
            set(event.target.value);
            clear(field);
          }}
        />
        <label htmlFor={`${id}-${field}`}>{label}</label>
      </div>
      {error(field)}
    </div>
  );

  return (
    <form
      ref={form}
      className={styles.form}
      onSubmit={send}
      noValidate
      aria-labelledby="prijava-naslov"
      data-form-leaving={leaving || undefined}
      inert={leaving || undefined}
    >
      {failure && (
        <p className={styles.failure} role="alert">
          <WebIcon name="warning" />
          <span>{failure}</span>
        </p>
      )}
      <div className={styles.fields}>
        {text("name", t("Ime i prezime"), name, setName, { type: "text", autoComplete: "name" })}
        {text("email", t("Email"), email, setEmail, {
          type: "email",
          inputMode: "email",
          autoComplete: "email",
          autoCapitalize: "none",
          spellCheck: false,
          dir: "ltr",
        })}
        {text("phone", t("Telefon"), phone, setPhone, {
          type: "tel",
          inputMode: "tel",
          autoComplete: "tel",
          dir: "ltr",
          placeholder: "+387 61 000 000",
        })}
        {text("town", t("Grad"), town, setTown, {
          type: "text",
          autoComplete: "address-level2",
        })}
      </div>

      <fieldset
        className={styles.group}
        data-invalid={problems.amount ? "" : undefined}
        aria-describedby={described("amount")}
      >
        <legend>{t("Okvirni iznos")}</legend>
        <div className={styles.tiles}>
          {investmentAmounts.map((item) => (
            <label className={styles.tile} key={item.id}>
              <input
                type="radio"
                name="amount"
                value={item.id}
                required
                checked={amount === item.id}
                aria-invalid={problems.amount ? true : undefined}
                onChange={() => {
                  setAmount(item.id);
                  clear("amount");
                }}
              />
              <strong>{t(item.label)}</strong>
              <WebIcon name="check" className={styles.tileCheck} />
            </label>
          ))}
        </div>
        {error("amount")}
      </fieldset>

      <fieldset
        className={styles.group}
        data-invalid={problems.models ? "" : undefined}
        aria-describedby={described("models")}
      >
        <legend>{t("Modeli koji te zanimaju")}</legend>
        <div className={styles.chips}>
          {investmentModels.map((model) => (
            <label className={styles.chip} key={model.id}>
              <input
                type="checkbox"
                name="models"
                value={model.id}
                checked={models.includes(model.id)}
                aria-invalid={problems.models ? true : undefined}
                onChange={(event) => {
                  setModels((current) =>
                    event.target.checked
                      ? [...current, model.id]
                      : current.filter((chosen) => chosen !== model.id),
                  );
                  clear("models");
                }}
              />
              <WebIcon name="check" size={16} />
              {t(model.name)}
            </label>
          ))}
        </div>
        {error("models")}
      </fieldset>

      <div>
        <label className={styles.consent} data-invalid={problems.consent ? "" : undefined}>
          <input
            type="checkbox"
            name="consent"
            required
            checked={consent}
            aria-invalid={problems.consent ? true : undefined}
            aria-describedby={described("consent")}
            onChange={(event) => {
              setConsent(event.target.checked);
              clear("consent");
            }}
          />
          <span>
            {rich(
              t(
                "Slažem se da me administracija AhiBizza kontaktira povodom ove prijave i prihvatam {privacy}.",
              ),
              {
                privacy: (
                  <Link href="/privatnost" target="_blank" rel="noopener">
                    {t("pravila privatnosti")}
                  </Link>
                ),
              },
            )}
          </span>
        </label>
        {error("consent")}
      </div>

      <button
        className={`button button-primary ${styles.submit}`}
        type="submit"
        disabled={sending}
        aria-busy={sending || undefined}
      >
        <SendLabel busy={sending} label={t("Pošalji prijavu")} busyLabel={t("Šaljemo…")} />
      </button>
    </form>
  );
}
