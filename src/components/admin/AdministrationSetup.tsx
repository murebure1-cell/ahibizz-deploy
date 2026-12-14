"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { useToast } from "../ui/Toast";
import { AdminScreen, Avatar, kit, Note, State } from "./AdminKit";
import styles from "./administration-setup.module.css";
import look from "./steps.module.css";

type SetupState = {
  actor: "founder-owner" | "administration";
  administration: { email: string; passwordSet: boolean } | null;
  handOverPending: boolean;
};

const addAccount = "/prijava?administracija=1";

function readState(value: unknown): SetupState | null {
  const v = value as Partial<SetupState> | null;
  if (!v || (v.actor !== "founder-owner" && v.actor !== "administration")) return null;
  return {
    actor: v.actor,
    administration:
      v.administration && typeof v.administration.email === "string"
        ? { email: v.administration.email, passwordSet: v.administration.passwordSet === true }
        : null,
    handOverPending: v.handOverPending === true,
  };
}

/**
 * "Odvojena administracija": the founder creates the "AhiBizz administracija" account, chooses
 * its password on a one-time link, signs it in beside his own, and from there hands the
 * administration over so his own account becomes an ordinary one with the founder mark.
 */
export function AdministrationSetup({ initial }: { initial: SetupState | null }) {
  const { t } = useI18n();
  const [state, setState] = useState(initial);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const [error, setError] = useState("");

  async function act(action: "create" | "link" | "hand-over") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account/administration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(result.code ?? "failed"));
      if (typeof result.link === "string") {
        setLink(result.link);
        setCopied(false);
      }
      const fresh = await fetch("/api/account/administration", { cache: "no-store" });
      if (fresh.ok) setState(readState(await fresh.json()));
      else if (action === "hand-over") setState((s) => s && { ...s, handOverPending: false });
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : "";
      setError(
        code === "ADMINISTRATION_EMAIL_TAKEN"
          ? t("Adresa administracija@ahibizz.com već pripada drugom nalogu.")
          : t("Nije uspjelo. Pokušaj ponovo."),
      );
    } finally {
      setBusy(false);
      setSure(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast(t("Link je kopiran."));
    } catch {
      setCopied(false);
    }
  }

  const admin = state?.administration;
  const step = (
    number: number,
    title: string,
    text: string,
    current: boolean,
    done: boolean,
    body?: ReactNode,
  ) => (
    <section
      className={look.step}
      data-current={current || undefined}
      data-done={done || undefined}
      aria-labelledby={`odvajanje-${number}`}
    >
      <i className={look.number} aria-hidden="true">
        {done ? <Icon name="check" /> : number}
      </i>
      <div>
        <h2 id={`odvajanje-${number}`}>{title}</h2>
        <p>{text}</p>
        {body && <div className={look.body}>{body}</div>}
      </div>
    </section>
  );
  return (
    <AdminScreen
      title={t("Odvojena administracija")}
      backHref="/administracija"
      backLabel={t("Nazad")}
    >
      {!state && (
        <Note tone="wait" icon="warning">
          {t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}
        </Note>
      )}

      {state?.actor === "founder-owner" && (
        <>
          <p className={look.lead}>
            {t(
              "Administracija dobija svoj nalog. Tvoj lični nalog postaje običan nalog s oznakom osnivača, bez ograničenja za djelatnosti i reelse.",
            )}
          </p>
          <div className={look.steps}>
            {step(
              1,
              t("Napravi administratorski nalog"),
              t(
                "Prijava: administrator ili administracija@ahibizz.com. Lozinku biraš ti, na jednokratnom linku koji vrijedi sat vremena.",
              ),
              !admin,
              Boolean(admin),
              admin ? (
                <div className={styles.account}>
                  <Avatar name={t("AhiBizz administracija")} />
                  <span className={kit.whoText}>
                    <b>{t("AhiBizz administracija")}</b>
                    <span dir="ltr">administrator · {admin.email}</span>
                  </span>
                  <State tone={admin.passwordSet ? "ok" : "wait"}>
                    {admin.passwordSet ? t("Lozinka postavljena") : t("Bez lozinke")}
                  </State>
                </div>
              ) : (
                <div className={look.actions}>
                  <button
                    type="button"
                    className="button button-ink"
                    disabled={busy}
                    onClick={() => void act("create")}
                  >
                    {busy ? t("Trenutak…") : t("Napravi administratorski nalog")}
                  </button>
                </div>
              ),
            )}
            {step(
              2,
              t("Jednokratni link"),
              t(
                "Vrijedi sat vremena i samo jednom. Ne šalji ga nikome. Na njemu izaberi lozinku administracije.",
              ),
              Boolean(admin) && !admin?.passwordSet,
              Boolean(admin?.passwordSet) && !link,
              admin ? (
                link ? (
                  <>
                    <code className={styles.code}>{link}</code>
                    <div className={look.actions}>
                      <a className="button button-ink" href={link} target="_blank" rel="noopener">
                        {t("Otvori link")}
                      </a>
                      <button type="button" className="button" onClick={() => void copy()}>
                        {copied ? t("Kopirano") : t("Kopiraj")}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className={look.actions}>
                    <button
                      type="button"
                      className={admin.passwordSet ? "button" : "button button-ink"}
                      disabled={busy}
                      onClick={() => void act("link")}
                    >
                      {admin.passwordSet ? t("Novi link za lozinku") : t("Napravi link")}
                    </button>
                    <span className={kit.quiet}>{t("Postavi lozinku na jednokratnom linku.")}</span>
                  </div>
                )
              ) : undefined,
            )}
            {step(
              3,
              t("Dodaj nalog"),
              t("Dodaj nalog i prijavi se kao administrator. Tvoj ostaje prijavljen."),
              Boolean(admin?.passwordSet),
              false,
              admin ? (
                <div className={look.actions}>
                  <Link className="button" href={addAccount} prefetch={false}>
                    {t("Dodaj nalog")}
                  </Link>
                </div>
              ) : undefined,
            )}
            {step(
              4,
              t("Završi odvajanje"),
              t("Kao administracija otvori ovu stranicu i pritisni „Završi odvajanje“."),
              false,
              false,
            )}
          </div>
        </>
      )}

      {state?.actor === "administration" &&
        (state.handOverPending ? (
          <div className={look.steps}>
            {step(
              4,
              t("Završi odvajanje"),
              t(
                "Odobravanje, objave i odluke od sada idu samo s ovog naloga. Tvoj lični nalog postaje običan nalog s oznakom „Osnivač AhiBizza“ i bez ograničenja za djelatnosti i reelse.",
              ),
              true,
              false,
              <div className={look.actions}>
                <button
                  type="button"
                  className="button button-ink"
                  disabled={busy}
                  onClick={() => (sure ? void act("hand-over") : setSure(true))}
                >
                  {busy
                    ? t("Trenutak…")
                    : sure
                      ? t("Sigurno? Pritisni ponovo")
                      : t("Završi odvajanje")}
                </button>
              </div>,
            )}
          </div>
        ) : (
          <div className={look.steps}>
            <section className={look.step} data-done="" aria-labelledby="odvajanje-gotovo">
              <i className={look.number} aria-hidden="true">
                <Icon name="check" />
              </i>
              <div>
                <h2 id="odvajanje-gotovo">{t("Administracija je odvojena.")}</h2>
                <p>
                  {t(
                    "Ovaj nalog radi administraciju. Na svoj lični profil prelaziš preko Menija → Prebaci nalog.",
                  )}
                </p>
                <div className={look.body}>
                  <div className={look.actions}>
                    <Link className="button button-ink" href="/administracija" prefetch={false}>
                      {t("Na administraciju")}
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          </div>
        ))}

      {error && (
        <div className={styles.error}>
          <Note tone="error" icon="warning" role="alert">
            {error}
          </Note>
        </div>
      )}
    </AdminScreen>
  );
}
