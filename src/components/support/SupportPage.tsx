"use client";

import { useState } from "react";
import {
  bankTransferText,
  donationAmountMinor,
  donationAmountText,
  type SupportConfig,
} from "../../lib/support";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { BackLink } from "../ui/BackLink";
import { rowStyles } from "../ui/Rows";
import { CopyPaymentDetails } from "./CopyPaymentDetails";
import styles from "./support.module.css";

const amounts = ["5", "10", "20", "50"];

export function SupportPage({
  config,
  back,
}: {
  config: SupportConfig;
  /** Where the screen was opened from (server/screen-back.ts). */
  back: { href: string; label: string };
}) {
  const t = useT();
  const methods = config.bankAccounts.map((bank) => ({
    id: `bank:${bank.id}`,
    label: bank.label,
  }));
  const [method, setMethod] = useState(methods[0]?.id ?? "");
  // A preselected common amount keeps the donate action usable on arrival.
  const [choice, setChoice] = useState("10");
  const [customAmount, setCustomAmount] = useState("");
  const bank = config.bankAccounts.find((entry) => method === `bank:${entry.id}`);
  const currency = bank?.currency;
  const amountMinor = currency
    ? donationAmountMinor(choice === "custom" ? customAmount : choice)
    : null;
  const amountText = currency && amountMinor ? donationAmountText(amountMinor, currency) : null;
  const details = bank
    ? [
        [t("Banka"), bank.name],
        ...(bank.iban ? [["IBAN", bank.iban]] : []),
        ...(bank.accountNumber ? [[t("Broj računa"), bank.accountNumber]] : []),
        ...(bank.bic ? [["SWIFT/BIC", bank.bic]] : []),
        ...(bank.address ? [[t("Adresa banke"), bank.address]] : []),
        ...(amountText ? [[t("Iznos"), amountText]] : []),
        [t("Svrha uplate"), config.purpose],
      ]
    : [];

  // As drawn (OstaloNovoApp, 2026-12-14): the bar with the way back and no large title, the
  // heart tile and the name, then the recipient, the way to pay, the amount and the details.
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <header className={rowStyles.bar} data-screen-bar="">
        <BackLink href={back.href} className={rowStyles.back}>
          <Icon name="chevron" />
          <span className={rowStyles.backText}>{t(back.label)}</span>
        </BackLink>
        <span className={rowStyles.small} aria-hidden="true">
          {t("Doniraj")}
        </span>
      </header>
      <header className={styles.intro}>
        <span className={styles.mark} aria-hidden="true">
          <Icon name="heart" />
        </span>
        <h1>{t("Doniraj za razvoj AhiBizza")}</h1>
        <p>{t("Dobrovoljna uplata za razvoj platforme.")}</p>
      </header>

      <div className={styles.recipient}>
        <div>
          <span>{t("Primalac")}</span>
          <strong>{config.recipient}</strong>
        </div>
        <span className={styles.recipientType}>{t("Fizičko lice")}</span>
      </div>

      <section className={styles.card} aria-label={t("Donacija")}>
        {methods.length > 1 && (
          <fieldset className={styles.choices}>
            <legend>{t("Način uplate")}</legend>
            <div className={styles.methodOptions}>
              {methods.map((option) => (
                <label
                  key={option.id}
                  className={styles.option}
                  data-selected={method === option.id}
                >
                  <input
                    type="radio"
                    name="donation-method"
                    value={option.id}
                    checked={method === option.id}
                    onChange={() => {
                      setMethod(option.id);
                      setChoice("10");
                      setCustomAmount("");
                    }}
                  />
                  {t(option.label)}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {currency && (
          <fieldset className={styles.choices}>
            <legend>{t("Iznos donacije")}</legend>
            <div className={styles.amountOptions}>
              {[...amounts, "custom"].map((option) => (
                <label key={option} className={styles.option} data-selected={choice === option}>
                  <input
                    type="radio"
                    name="donation-amount"
                    value={option}
                    checked={choice === option}
                    onChange={() => setChoice(option)}
                  />
                  {option === "custom"
                    ? t("Drugi iznos")
                    : `${option} ${currency === "BAM" ? "KM" : "EUR"}`}
                </label>
              ))}
            </div>
            {choice === "custom" && (
              <label className={styles.customAmount}>
                <span>Iznos u {currency === "BAM" ? "KM" : "EUR"}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  maxLength={13}
                  autoComplete="off"
                  value={customAmount}
                  aria-invalid={Boolean(customAmount && !amountMinor)}
                  onChange={(event) => setCustomAmount(event.target.value)}
                />
                {customAmount && !amountMinor && (
                  <span role="status">
                    {t("Unesi iznos veći od nule, s najviše dvije decimale.")}
                  </span>
                )}
              </label>
            )}
          </fieldset>
        )}
        {bank && (
          <section className={styles.bankDetails} aria-label={t(bank.label)}>
            <h2>{t("Podaci za uplatu")}</h2>
            <dl className={styles.details}>
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd
                    className={
                      label === "IBAN" || label === t("Broj računa") ? styles.account : undefined
                    }
                  >
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            {bank.note && <p className={styles.bankNote}>{t(bank.note)}</p>}
            <CopyPaymentDetails
              key={`${bank.id}:${amountMinor ?? 0}`}
              text={bankTransferText(config, bank.id, amountMinor ?? undefined)}
            />
          </section>
        )}
      </section>
    </main>
  );
}
