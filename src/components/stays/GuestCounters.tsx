"use client";
import { useId } from "react";
import { stayGuestsFit } from "../../lib/stays";
import flow from "../booking/request-flow.module.css";
import { useT } from "../i18n/LocaleProvider";

/**
 * One count with a button on each side (Airbnb's "Who?" row): what is counted, the number, and
 * the two round buttons. A button that cannot step further stays in the tab order and says so
 * (aria-disabled), so focus does not fall off it when the count reaches its end; the number is
 * read out when it changes.
 */
function Counter({
  label,
  hint,
  value,
  canLess,
  canMore,
  frozen,
  onChange,
}: {
  label: string;
  /** Who is counted here, by age (the owner's decision of 2026-12-12: children are up to 17). */
  hint: string;
  value: number;
  canLess: boolean;
  canMore: boolean;
  frozen: boolean;
  onChange: (next: number) => void;
}) {
  const t = useT();
  const name = useId();
  const about = useId();
  const step = (by: number, allowed: boolean) => () => {
    if (allowed && !frozen) onChange(value + by);
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: A row of two buttons and a number, named by its label; a fieldset would bring its own frame.
    <div className={flow.counter} role="group" aria-labelledby={name} aria-describedby={about}>
      <span className={flow.counterText}>
        <strong id={name} className={flow.counterName}>
          {label}
        </strong>
        <span id={about} className={flow.counterHint}>
          {hint}
        </span>
      </span>
      <span className={flow.counterControls}>
        <button
          type="button"
          className={flow.counterStep}
          aria-label={t("Smanji: {what}", { what: label })}
          aria-disabled={!canLess || frozen}
          onClick={step(-1, canLess)}
        >
          <span aria-hidden="true">−</span>
        </button>
        <output className={flow.counterValue} aria-live="polite" aria-atomic="true">
          {value}
        </output>
        <button
          type="button"
          className={flow.counterStep}
          aria-label={t("Povećaj: {what}", { what: label })}
          aria-disabled={!canMore || frozen}
          onClick={step(1, canMore)}
        >
          <span aria-hidden="true">+</span>
        </button>
      </span>
    </div>
  );
}

/**
 * "Ko dolazi?": adults (at least one) and children (from none), together no more than the unit
 * takes. A guest counts as a child up to 17 (the owner's decision of 2026-12-12), which each row
 * says under its name; the server is told the two counts and no age. The server checks the same count again when the request is sent.
 */
export function GuestCounters({
  adults,
  kids,
  limit,
  frozen = false,
  onChange,
}: {
  adults: number;
  /** The children who come; not named "children", which React keeps for what a component holds. */
  kids: number;
  /** The most people together: the unit's own limit, or the technical ceiling. */
  limit: number;
  frozen?: boolean;
  onChange: (next: { adults: number; children: number }) => void;
}) {
  const t = useT();
  return (
    <div className={flow.counters}>
      <Counter
        label={t("Odrasli")}
        hint={t("18 i više godina")}
        value={adults}
        canLess={stayGuestsFit(adults - 1, kids, limit)}
        canMore={stayGuestsFit(adults + 1, kids, limit)}
        frozen={frozen}
        onChange={(next) => onChange({ adults: next, children: kids })}
      />
      <Counter
        label={t("Djeca")}
        hint={t("Do 17 godina")}
        value={kids}
        canLess={stayGuestsFit(adults, kids - 1, limit)}
        canMore={stayGuestsFit(adults, kids + 1, limit)}
        frozen={frozen}
        onChange={(next) => onChange({ adults, children: next })}
      />
    </div>
  );
}
