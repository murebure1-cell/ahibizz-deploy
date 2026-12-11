"use client";
import Link from "next/link";
import { type ReactNode, useActionState, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import styles from "./deletion.module.css";
import { submitSupportRequest } from "./request-actions";

/**
 * A deletion request that is waiting (prototype v5/nalog.html, brisanje, once sent): a note with
 * the day it was sent, and the way back to Postavke at the foot while the app is open.
 */
export function DeletionSent({
  date,
  back,
  focus = false,
}: {
  date: string;
  back: boolean;
  /** Just sent on this page: the note takes the focus, so a screen reader reads it. */
  focus?: boolean;
}) {
  const t = useT();
  const title = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  return (
    <>
      <div className={styles.note} data-kind="wait" role="status">
        <Icon name="clock" />
        <p>
          <strong ref={title} tabIndex={focus ? -1 : undefined}>
            {t("Zahtjev je poslan")}
          </strong>
          {t("Zahtjev za brisanje naloga je poslan {date}. Podrška ga obrađuje.", { date })}
        </p>
      </div>
      {back && (
        <div className={styles.foot} data-sticky="">
          <Link
            href="/nalog?odjeljak=postavke"
            className="button button-ink button-block"
            prefetch={false}
          >
            {t("Nazad na postavke")}
          </Link>
        </div>
      )}
    </>
  );
}

/**
 * The request itself: the danger action at the foot opens a sheet that asks once more, and only
 * its "Pošalji zahtjev" sends it, with the explicit confirmation the server requires. What it
 * sends is as before (request-actions.ts).
 */
export function DeletionRequest({
  actor,
  today,
  open: appOpen,
  children,
}: {
  actor: string;
  /** Today, written as the sent note writes its day. */
  today: string;
  /** The app is open for this visitor: the foot stays in reach and leads back to Postavke. */
  open: boolean;
  /** What the screen says before the request; it gives way to the note once it is sent. */
  children: ReactNode;
}) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [result, action, pending] = useActionState(submitSupportRequest, {
    sent: false,
    message: "",
  });
  if (result.sent) return <DeletionSent date={today} back={appOpen} focus />;
  return (
    <>
      {children}
      {result.message && (
        <div className={styles.note} data-kind="error" role="alert">
          <Icon name="warning" />
          <p>{t(result.message)}</p>
        </div>
      )}
      <form
        action={action}
        onSubmit={() => setAsking(false)}
        className={styles.foot}
        data-sticky={appOpen ? "" : undefined}
      >
        <input type="hidden" name="actor" value={actor} />
        <input type="hidden" name="subject" value="deletion" />
        <input type="hidden" name="reference" value="" />
        <input type="hidden" name="confirm" value="yes" />
        <button
          type="button"
          className="button button-danger button-block"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={() => setAsking(true)}
        >
          {pending ? t("Šaljem…") : t("Pošalji zahtjev za brisanje")}
        </button>
        <Sheet
          open={asking}
          onClose={() => setAsking(false)}
          title={t("Brisanje naloga")}
          closeLabel={t("Zatvori")}
        >
          <p className={styles.ask}>{t("Poslati zahtjev za brisanje naloga?")}</p>
          <p className={styles.askText}>
            {t("Brisanjem se brišu profil, djelatnosti, poruke i reels. Ovo se ne može poništiti.")}
          </p>
          <div className={styles.askFoot}>
            <button type="button" className="button-link" onClick={() => setAsking(false)}>
              {t("Zadrži nalog")}
            </button>
            <button type="submit" className="button button-danger">
              {t("Pošalji zahtjev")}
            </button>
          </div>
        </Sheet>
      </form>
    </>
  );
}
