"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { enterpriseOffer, type PackageId, packageName } from "../../lib/packages";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { rowStyles } from "../ui/Rows";
import { ResultBar } from "./PayParts";
import pay from "./pay.module.css";

/**
 * The return page while the payment is not settled yet: it asks the server every five seconds,
 * at most 24 times. A paid order redraws the page as "Plaćeno"; a failed one goes back to the
 * payment page. Nothing from the address but the order's id is ever used. Without a package it
 * waits for an order of Ahi credits, in the same way.
 */
export function ReturnStatus({
  accountId,
  orderId,
  package: pkg,
  held,
  preview = false,
}: {
  accountId: string;
  orderId: string;
  /** The package being paid; absent for an order of Ahi credits. */
  package?: PackageId;
  /** The payment is kept for the administration to check. */
  held: boolean;
  /** For the preview pages only: the server is not asked. */
  preview?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<"waiting" | "stopped" | "held">(held ? "held" : "waiting");
  const back = pkg ? "/naplata" : "/naplata/krediti";
  useEffect(() => {
    if (held || preview) return;
    let active = true;
    let count = 0;
    let timer: number | undefined;
    const ask = async () => {
      count++;
      let outcome: unknown = null;
      try {
        const response = await fetch(
          `/api/checkout/${pkg ? "membership" : "credits"}/orders/${orderId}`,
          {
            credentials: "same-origin",
            cache: "no-store",
            headers: { "X-AhiBizz-Account-ID": accountId },
          },
        );
        outcome = response.ok ? ((await response.json()) as { state?: unknown }).state : null;
      } catch {
        outcome = null;
      }
      if (!active) return;
      if (outcome === "paid") router.refresh();
      else if (outcome === "failed")
        router.replace(pkg ? `/naplata/placanje?paket=${pkg}` : "/naplata/krediti");
      else if (outcome === "held") setState("held");
      else if (count >= 24) setState("stopped");
      else timer = window.setTimeout(ask, 5000);
    };
    timer = window.setTimeout(ask, 5000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [accountId, held, orderId, pkg, preview, router]);
  return (
    <div className={`${rowStyles.screen} ${pay.result}`} data-design="payment-waiting">
      <ResultBar
        title={pkg ? t("Članarina {name}", { name: packageName(pkg) }) : t("Ahi krediti")}
      />
      <div className={pay.empty}>
        <span className={pay.mark}>
          <Icon name="clock" aria-hidden="true" />
        </span>
        <h1>{pkg ? t("Članarina {name}", { name: packageName(pkg) }) : t("Ahi krediti")}</h1>
        <p>
          {pkg
            ? t("Članarina se ne uključuje dok plaćanje ne prođe.")
            : t("Krediti se dodaju čim uplata prođe.")}
        </p>
        {state === "waiting" && <span className={pay.spinner} aria-hidden="true" />}
      </div>
      {state !== "waiting" && (
        <div className={pay.wide}>
          <Link className="button button-primary" href={back}>
            {pkg ? t("Moja članarina") : t("Ahi krediti")}
          </Link>
          {state === "held" && (
            <Link className={pay.textButton} href={enterpriseOffer.contactHref}>
              {t("Piši podršci")}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
