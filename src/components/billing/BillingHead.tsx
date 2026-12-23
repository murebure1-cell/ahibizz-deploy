import Link from "next/link";
import { localNumber } from "../../lib/number-format";
import { useI18n } from "../i18n/LocaleProvider";
import { PanelHead, panel } from "../ui/Panel";

type Part = "membership" | "credits" | "invoices";

/** The head the three parts of "Članarina i krediti" share on a computer. */
export function BillingHead({
  current,
  credits,
}: {
  current: Part;
  /** The balance; absent while credits are not offered. */
  credits?: number;
}) {
  const { t, locale } = useI18n();
  const title = t("Članarina i krediti");
  const part = (id: Part, href: string, label: string, count?: string) => (
    <Link href={href} prefetch={false} aria-current={id === current ? "page" : undefined}>
      {label}
      {count && <span>{count}</span>}
    </Link>
  );
  return (
    <>
      <PanelHead title={title} />
      <nav className={panel.segment} aria-label={title}>
        {part("membership", "/naplata", t("Članarina"))}
        {credits !== undefined &&
          part("credits", "/naplata/krediti", t("Ahi krediti"), localNumber(locale, credits))}
        {part("invoices", "/naplata?odjeljak=racuni", t("Računi"))}
      </nav>
    </>
  );
}
