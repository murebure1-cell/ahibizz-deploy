"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { systemBack } from "../../lib/admin-navigation";
import type { Administrator } from "../../lib/admin-system";
import type { AdministrationState } from "../../server/auth/administration";
import { phCrownSimple, phShield } from "../ph-icons";
import { PanelGroup, PanelItem, PanelLight, panel } from "../ui/Panel";
import { useToast } from "../ui/Toast";
import { AdminScreen } from "./AdminScreen";
import system from "./admin-system.module.css";
import styles from "./administration-setup.module.css";

const addAccount = "/prijava?administracija=1";

function readState(value: unknown): AdministrationState | null {
  const v = value as Partial<AdministrationState> | null;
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
 * "Ko vodi administraciju": the accounts that lead it, and how it is handed over. The founder
 * creates the "AhiBizz administracija" account, chooses its password on a one-time link, signs it
 * in beside their own, and from there hands the administration over, so their own account becomes
 * an ordinary one with the founder mark.
 */
export function AdministrationSetup({
  initial,
  administrators,
}: {
  initial: AdministrationState;
  administrators: readonly Administrator[];
}) {
  const [state, setState] = useState<AdministrationState | null>(initial);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const router = useRouter();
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
      // The list of accounts comes from the page.
      router.refresh();
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : "";
      setError(
        code === "ADMINISTRATION_EMAIL_TAKEN"
          ? "Adresa administracija@ahibizz.com već pripada drugom nalogu."
          : "Nije uspjelo. Pokušaj ponovo.",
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
      toast("Link je kopiran.");
    } catch {
      setCopied(false);
    }
  }

  const admin = state?.administration;
  return (
    <AdminScreen title="Ko vodi administraciju" back={systemBack}>
      <div className={panel.halves}>
        <div>
          <PanelGroup title="Nalozi">
            {administrators.map((person) => (
              <PanelItem
                key={person.id}
                icon={person.owner ? phShield : phCrownSimple}
                title={person.name}
                sub={<span className={system.whole}>{person.email}</span>}
                end={[person.owner && "Administracija", person.founder && "Osnivač"]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ))}
          </PanelGroup>
          {administrators.some((person) => person.founder) && (
            <p className={panel.note}>
              Odlučuje nalog administracije. Osnivač samo dobija obavijesti o onome što čeka.
            </p>
          )}
        </div>
        <div>
          {!state && (
            <p className={panel.error} role="alert">
              Ovo trenutno nije dostupno. Pokušaj kasnije.
            </p>
          )}

          {state?.actor === "founder-owner" && (
            <section className={panel.card}>
              <h2 className={panel.cardTitle}>Predaja administracije</h2>
              <p className={system.words}>
                Administracija dobija svoj nalog. Tvoj lični nalog postaje običan nalog s oznakom
                osnivača, bez ograničenja za djelatnosti i reelove.
              </p>
              {!admin ? (
                <>
                  <p className={system.words}>
                    Prijava: administrator ili administracija@ahibizz.com. Lozinku biraš ti, na
                    jednokratnom linku koji vrijedi sat vremena.
                  </p>
                  <div className={system.actions}>
                    <button
                      type="button"
                      className={panel.main}
                      disabled={busy}
                      onClick={() => void act("create")}
                    >
                      {busy ? "Trenutak…" : "Napravi administratorski nalog"}
                    </button>
                  </div>
                </>
              ) : (
                <ol className={styles.steps}>
                  <li>
                    <span>
                      Postavi lozinku na jednokratnom linku.
                      <PanelLight first tone={admin.passwordSet ? "accent" : "warn"}>
                        {admin.passwordSet ? "Lozinka postavljena" : "Bez lozinke"}
                      </PanelLight>
                    </span>
                    {link ? (
                      <div className={styles.link} role="status">
                        <p className={system.words}>
                          Link vrijedi sat vremena i samo jednom. Ne šalji ga nikome. Na njemu
                          izaberi lozinku administracije.
                        </p>
                        <code>{link}</code>
                        <div className={system.actions}>
                          <a className={panel.main} href={link} target="_blank" rel="noopener">
                            Otvori link
                          </a>
                          <button type="button" className={panel.quiet} onClick={() => void copy()}>
                            {copied ? "Kopirano" : "Kopiraj"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={panel.quiet}
                        disabled={busy}
                        onClick={() => void act("link")}
                      >
                        {admin.passwordSet ? "Novi link za lozinku" : "Napravi link"}
                      </button>
                    )}
                  </li>
                  <li>
                    <span>
                      Dodaj nalog i prijavi se kao administrator ({admin.email}). Tvoj ostaje
                      prijavljen.
                    </span>
                    <Link className={panel.quiet} href={addAccount} prefetch={false}>
                      Dodaj nalog
                    </Link>
                  </li>
                  <li>
                    <span>
                      Kao administracija otvori ovu stranicu i pritisni „Završi odvajanje”.
                    </span>
                  </li>
                </ol>
              )}
            </section>
          )}
          {state?.actor === "administration" &&
            (state.handOverPending ? (
              <section className={panel.card}>
                <h2 className={panel.cardTitle}>Završi odvajanje</h2>
                <p className={system.words}>
                  Odobravanje, objave i odluke od sada idu samo s ovog naloga. Tvoj lični nalog
                  postaje običan nalog s oznakom „Osnivač AhiBizza” i bez ograničenja za djelatnosti
                  i reelove.
                </p>
                <div className={system.actions}>
                  <button
                    type="button"
                    className={panel.main}
                    disabled={busy}
                    onClick={() => (sure ? void act("hand-over") : setSure(true))}
                  >
                    {busy ? "Trenutak…" : sure ? "Sigurno? Pritisni ponovo" : "Završi odvajanje"}
                  </button>
                </div>
              </section>
            ) : (
              <section className={panel.card}>
                <h2 className={panel.cardTitle}>Administracija je odvojena</h2>
                <p className={system.words}>
                  Ovaj nalog radi administraciju. Na svoj lični profil prelaziš dugmetom „Prebaci
                  nalog”.
                </p>
              </section>
            ))}

          {error && (
            <p className={panel.error} role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </AdminScreen>
  );
}
