"use client";
import { type ReactNode, useState } from "react";
import { bookingDate } from "../../lib/booking";
import {
  cancelDeadline,
  cancelRuleText,
  type HouseRuleLine,
  hasCancelRule,
  hasHouseRules,
  houseRuleLines,
  type StayRules,
} from "../../lib/stay-rules";
import { Icon, type IconName } from "../Icon";
import { useI18n, useT } from "../i18n/LocaleProvider";
import { Row } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import styles from "./stay-rules.module.css";

/** How a line reads at a glance: an hour, allowed, on agreement, not allowed. */
const toneIcons: Record<HouseRuleLine["tone"], IconName> = {
  time: "clock",
  allowed: "check",
  ask: "info",
  forbidden: "block",
};

/** Whose the rules are, said wherever they are shown: the business's, not AhiBizz's. */
function Whose({ children }: { children: ReactNode }) {
  return <p className={styles.whose}>{children}</p>;
}

/**
 * The business's house rules in full (Airbnb's "House rules" screen): one line for each part the
 * business entered, then its own words. The business's text is shown as written, in its own
 * direction, and is not translated.
 */
export function HouseRules({ rules }: { rules: StayRules }) {
  const t = useT();
  const lines = houseRuleLines(rules);
  return (
    <div className={styles.rules} data-design="house-rules">
      {lines.length > 0 && (
        <ul className={styles.lines}>
          {lines.map((line) => (
            <li key={line.key} data-tone={line.tone}>
              <Icon name={toneIcons[line.tone]} aria-hidden="true" />
              <span>{t(line.text, line.vars)}</span>
            </li>
          ))}
        </ul>
      )}
      {rules.extraRules && (
        <div className={styles.own}>
          <h3>{t("Dodatna pravila")}</h3>
          <p dir="auto">{rules.extraRules}</p>
        </div>
      )}
      <Whose>{t("Kućni red određuje i provodi djelatnost, ne AhiBizz.")}</Whose>
    </div>
  );
}

/**
 * The business's rule of cancelling in full: the rule in one sentence, for a stay with a day of
 * arrival the last day that keeps to it, the business's own note, and whose the rule is. The app
 * does not carry the rule out, and says so.
 */
export function CancelRule({
  days,
  note,
  stay,
}: {
  days: number;
  note: string | null;
  /** The stay the rule is read for: its arrival and today on the business's clock. */
  stay?: { checkIn: string; today: string };
}) {
  const { t, locale } = useI18n();
  const deadline = stay && days > 0 ? cancelDeadline(stay.checkIn, days, stay.today) : null;
  return (
    <div className={styles.rules} data-design="cancel-rule">
      <p className={styles.lead}>{t(cancelRuleText(days), { count: days })}</p>
      {deadline && (
        <p className={styles.deadline} data-passed={deadline.passed || undefined}>
          <span>
            {t("Za ovaj boravak to je do: {date}", {
              date: bookingDate(`${deadline.lastDay}T12:00:00Z`, "UTC", { locale }),
            })}
          </span>
          {deadline.passed && <span>{t("Taj dan je prošao.")}</span>}
        </p>
      )}
      {note && (
        <div className={styles.own}>
          <h3>{t("Napomena djelatnosti")}</h3>
          <p dir="auto">{note}</p>
        </div>
      )}
      <Whose>{t("Pravilo određuje djelatnost, ne AhiBizz. Aplikacija ga ne provodi sama.")}</Whose>
    </div>
  );
}

/** The first lines of the house rules, for the row that opens them. */
export function houseRulesSummary(
  rules: StayRules,
  t: (text: string, vars?: Record<string, string | number>) => string,
) {
  const lines = houseRuleLines(rules).map((line) => t(line.text, line.vars));
  if (!lines.length) return t("Dodatna pravila");
  const shown = lines.slice(0, 2).join(" · ");
  return lines.length > 2 || rules.extraRules ? `${shown} · …` : shown;
}

/**
 * "Šta treba znati" on the business's page (Airbnb's "Things to know"): a row for the house rules
 * and a row for the rule of cancelling, each with a short summary, each opening the whole of it in
 * a sheet. A part the business did not enter has no row, and with neither nothing is drawn.
 */
export function StayRulesRows({ rules }: { rules: StayRules | null }) {
  const t = useT();
  const [open, setOpen] = useState<"house" | "cancel" | null>(null);
  const house = hasHouseRules(rules);
  const cancel = hasCancelRule(rules);
  if (!rules || (!house && !cancel)) return null;
  return (
    <section className={styles.know} aria-label={t("Šta treba znati")} data-design="stay-rules">
      <h3>{t("Šta treba znati")}</h3>
      <div className={styles.knowRows}>
        {house && (
          <Row
            icon="doc"
            title={t("Kućni red")}
            sub={houseRulesSummary(rules, t)}
            onClick={() => setOpen("house")}
          />
        )}
        {cancel && (
          <Row
            icon="calendar"
            title={t("Pravila otkazivanja")}
            sub={t(cancelRuleText(rules.cancelDays), { count: rules.cancelDays })}
            onClick={() => setOpen("cancel")}
          />
        )}
      </div>
      <p className={styles.knowWhose}>{t("Pravila određuje djelatnost, ne AhiBizz.")}</p>
      <Sheet
        open={open === "house"}
        onClose={() => setOpen(null)}
        title={t("Kućni red")}
        closeLabel={t("Zatvori")}
      >
        {house && <HouseRules rules={rules} />}
      </Sheet>
      <Sheet
        open={open === "cancel"}
        onClose={() => setOpen(null)}
        title={t("Pravila otkazivanja")}
        closeLabel={t("Zatvori")}
      >
        {cancel && <CancelRule days={rules.cancelDays} note={rules.cancelNote} />}
      </Sheet>
    </section>
  );
}

/**
 * The same rules inside the request, before it is sent: everything the business entered, read in
 * place. There is nothing to tick: the guest reads them, and the request says which rule of
 * cancelling it was sent under.
 */
export function StayRulesInRequest({
  rules,
  stay,
}: {
  rules: StayRules | null;
  /** The nights asked for: the rule of cancelling then names its last day for them. */
  stay?: { checkIn: string; today: string };
}) {
  const t = useT();
  const house = hasHouseRules(rules);
  const cancel = hasCancelRule(rules);
  if (!rules || (!house && !cancel)) return null;
  return (
    <section className={styles.inRequest} aria-label={t("Šta treba znati")}>
      <h3>{t("Šta treba znati")}</h3>
      {cancel && (
        <div className={styles.part}>
          <h4>{t("Pravila otkazivanja")}</h4>
          <CancelRule days={rules.cancelDays} note={rules.cancelNote} stay={stay} />
        </div>
      )}
      {house && (
        <div className={styles.part}>
          <h4>{t("Kućni red")}</h4>
          <HouseRules rules={rules} />
        </div>
      )}
    </section>
  );
}

/**
 * The business's rule, said again in the sheet that asks whether to give a stay up. It reminds;
 * the button under it works as it always did.
 */
export function CancelRuleReminder({
  days,
  note,
  checkIn,
  today,
}: {
  days: number;
  note: string | null;
  checkIn: string;
  today: string;
}) {
  const { t, locale } = useI18n();
  const deadline = days > 0 ? cancelDeadline(checkIn, days, today) : null;
  return (
    <div className={styles.reminder} data-design="cancel-rule-reminder">
      <strong>{t("Pravilo djelatnosti")}</strong>
      <p>{t(cancelRuleText(days), { count: days })}</p>
      {deadline && (
        <p>
          {t("Za ovaj boravak to je do: {date}", {
            date: bookingDate(`${deadline.lastDay}T12:00:00Z`, "UTC", { locale }),
          })}
        </p>
      )}
      {deadline?.passed && (
        <p>
          {t(
            "Taj dan je prošao. Otkazivanje u aplikaciji i dalje radi, a o ostalom se dogovaraš s djelatnošću.",
          )}
        </p>
      )}
      {note && <p dir="auto">{note}</p>}
    </div>
  );
}
