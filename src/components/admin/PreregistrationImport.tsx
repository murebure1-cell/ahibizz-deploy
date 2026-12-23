"use client";

import { useEffect, useState } from "react";
import { adminMailPath } from "../../lib/admin-navigation";
import { counted, groupDigits } from "../../lib/admin-overview";
import { AdminRequestError, adminActorRequest, responseData } from "../../lib/admin-responses";
import { businessGapLabel } from "../../lib/business-completeness";
import {
  type PlanLine,
  type PreregistrationProblem,
  preregistrationLimits,
} from "../../lib/preregistration-import";
import { timeoutSignal } from "../../lib/timeout-signal";
import type {
  NoticePreview,
  NoticeSending,
  NoticeStatus,
  PreregistrationCheck,
  PreregistrationRun,
  RunLine,
} from "../../server/preregistration/service";
import { phEye } from "../ph-icons";
import { PanelFact, PanelGroup, PanelItem, PanelList, PanelSection, panel } from "../ui/Panel";
import { AdminScreen } from "./AdminScreen";
import content from "./content-admin.module.css";
import { FilePicker } from "./FilePicker";
import styles from "./preregistration-import.module.css";

const problemText: Record<PreregistrationProblem["code"], string> = {
  FILE_TOO_LARGE: "Datoteka je veća od 12 MB.",
  INVALID_FILE: "Ovo nije pripremljena datoteka pretprijava.",
  INVALID_RECORD: "Zapis nema očekivana polja.",
  INVALID_FIELD: "Polje nije ispravno.",
  INVALID_LOGO: "Logo nije ispravna slika.",
  DUPLICATE_SOURCE: "Isti zapis stoji dvaput.",
  OWNER_MISMATCH: "Ista email adresa stoji s drugim imenom ili drugom odlukom o obavijesti.",
  DUPLICATE_BUSINESS: "Ista osoba ima dvije djelatnosti istog naziva.",
  ACCOUNT_SUSPENDED: "Nalog s ovom adresom je suspendovan.",
  ACCOUNT_NOT_PERSONAL: "Ova adresa pripada administraciji.",
  ACCOUNT_UNCONFIRMED:
    "Nalog s ovom adresom već postoji, a adresa nije potvrđena. Osoba je prvo potvrđuje, ili zapis izostavi iz datoteke.",
  SOURCE_OTHER_ACCOUNT: "Ovaj zapis je već uvezen na drugu email adresu.",
  CATEGORY_CONFLICT: "Kategorija se ne može jednoznačno odrediti.",
  LOGO_UNREADABLE: "Logo se ne može obraditi.",
};
const resultText: Record<RunLine["result"], string> = {
  created: "Napravljen nalog i djelatnost",
  attached: "Djelatnost dodana postojećem nalogu",
  already: "Već uvezeno",
  erased: "Obrisano na zahtjev",
  upgraded: "Objavljeno",
  unpublishable: "Ranije uvezeno · nacrt se ne može objaviti",
  failed: "Nije upisano",
  skipped: "Nije obrađeno",
};

function written(result: RunLine["result"]) {
  return result === "created" || result === "attached" || result === "upgraded";
}

/** How long the server may take to check a file before the check is offered again. */
const checkTimeoutMs = 30_000;

function failure(error: unknown): string {
  const code = error instanceof AdminRequestError ? error.code : "";
  const status = error instanceof AdminRequestError ? error.status : 0;
  if (status === 401) return "Prijava više nije dostupna. Prijavi se ponovo.";
  if (status === 403) return "Nemaš pristup ovoj radnji.";
  if (status === 413) return problemText.FILE_TOO_LARGE;
  if (status === 429) return "Previše pokušaja. Pokušaj ponovo za nekoliko minuta.";
  if (code === "RECIPIENTS_CHANGED")
    return "Broj primalaca se promijenio. Provjeri novi broj i potvrdi ponovo.";
  if (code === "APP_OPEN") return "Aplikacija je otvorena, pa se ova obavijest više ne šalje.";
  if (code === "PREREGISTRATION_NOT_FOUND") return "Nema pretprijave s tom email adresom.";
  if (code === "ACCOUNT_IN_USE")
    return "Ovaj nalog je već u upotrebi. Briše se kroz zahtjev iz samog naloga.";
  return "Radnja nije uspjela. Ništa nije potvrđeno; provjeri i pokušaj ponovo.";
}

function lineState(line: PlanLine): string {
  if (line.state === "already") return "Već uvezeno";
  if (line.state === "erased") return "Obrisano na zahtjev";
  if (line.state === "upgraded") return "Ranije uvezeno · bit će objavljeno";
  if (line.state === "unpublishable") return "Ranije uvezeno · nacrt se ne može objaviti";
  if (!line.createsBusiness) return "Nalog već ima ovu djelatnost";
  return line.state === "create" ? "Novi nalog i djelatnost" : "Djelatnost uz postojeći nalog";
}

/** One e-mail exactly as its person would read it, folded until asked for. */
function MailPreview({ mail, label }: { mail: NoticePreview; label: string }) {
  return (
    <details className={styles.mail}>
      <summary>{label}</summary>
      <p className={content.hint}>
        <bdi>{mail.name}</bdi> · <bdi>{mail.email}</bdi>
      </p>
      <strong>{mail.subject}</strong>
      <p className={content.words}>{mail.lines.join("\n\n")}</p>
    </details>
  );
}

/**
 * Pre-registrations, for the administration: choose the prepared file and see what it would
 * create, run the import, then send the one e-mail to the people it brought in. Each step is
 * asked for by a press of its own and confirmed on the page, never in a browser dialog.
 *
 * `fixture` is for the local preview only: it shows a result without a server, and no request
 * is made.
 */
export function PreregistrationImport({
  operatorId,
  notices: initialNotices,
  fixture,
}: {
  operatorId: string;
  notices: NoticeStatus | null;
  fixture?: {
    fileName: string;
    check?: PreregistrationCheck;
    run?: PreregistrationRun;
    waiting?: NoticePreview[];
  };
}) {
  const request = adminActorRequest(operatorId);
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState(fixture?.fileName ?? "");
  const [check, setCheck] = useState<PreregistrationCheck | null>(fixture?.check ?? null);
  const [run, setRun] = useState<PreregistrationRun | null>(fixture?.run ?? null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState<"" | "check" | "run" | "send" | "erase">("");
  const [error, setError] = useState("");
  const [notices, setNotices] = useState(initialNotices);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState<number | null>(null);
  const [sendError, setSendError] = useState("");
  const [eraseEmail, setEraseEmail] = useState("");
  const [eraseAgreed, setEraseAgreed] = useState(false);
  const [eraseNote, setEraseNote] = useState<{ text: string; bad: boolean } | null>(null);
  // The e-mails that wait, as the server would write them now; null while they are not known.
  const [waiting, setWaiting] = useState<NoticePreview[] | null>(fixture?.waiting ?? null);
  const [reload, setReload] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again only when something was imported, sent or erased
  useEffect(() => {
    if (fixture) return;
    const controller = new AbortController();
    request("/api/admin/preregistrations/mails", { signal: controller.signal })
      .then(responseData)
      .then((data) => {
        if (!controller.signal.aborted)
          setWaiting((data as unknown as { mails: NoticePreview[] }).mails);
      })
      .catch(() => {
        if (!controller.signal.aborted) setWaiting(null);
      });
    return () => controller.abort();
  }, [operatorId, reload]);

  // The file whose check failed, for "Pokušaj ponovo"; a check changes nothing, so it repeats.
  const [checkAgain, setCheckAgain] = useState<File | null>(null);
  const post = async (action: string, body: BodyInit, signal?: AbortSignal) =>
    responseData(
      await request(`/api/admin/preregistrations/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal,
      }),
    );
  async function refreshNotices() {
    if (fixture) return;
    try {
      const data = await responseData(await request("/api/admin/preregistrations/notice"));
      setNotices(data as unknown as NoticeStatus);
    } catch {
      // The numbers on the page stay; the next step asks the server again anyway.
    }
    setReload((value) => value + 1);
  }

  async function choose(selected: File | undefined) {
    setFile(null);
    setFileName("");
    setCheck(null);
    setRun(null);
    setAgreed(false);
    setError("");
    setCheckAgain(null);
    if (!selected || fixture) return;
    setFileName(selected.name);
    if (selected.size > preregistrationLimits.file) {
      setCheck({
        status: "invalid",
        problems: [{ record: null, field: null, code: "FILE_TOO_LARGE" }],
      });
      return;
    }
    setBusy("check");
    // A check that hangs ends as a failure with "Pokušaj ponovo", never as endless waiting.
    const timed = timeoutSignal(new AbortController().signal, checkTimeoutMs);
    try {
      setCheck((await post("check", selected, timed.signal)) as unknown as PreregistrationCheck);
      setFile(selected);
    } catch (problem) {
      setError(failure(problem));
      setCheckAgain(selected);
    } finally {
      timed.clear();
      setBusy("");
    }
  }
  async function start() {
    if (!file || busy || !agreed || check?.status !== "ready") return;
    setBusy("run");
    setError("");
    try {
      const result = (await post("import", file)) as unknown as PreregistrationRun;
      if ("lines" in result) setRun(result);
      else setCheck(result);
      setAgreed(false);
      await refreshNotices();
    } catch (problem) {
      setError(failure(problem));
    } finally {
      setBusy("");
    }
  }
  async function send() {
    if (busy || !notices?.waiting) return;
    setBusy("send");
    setSendError("");
    setConfirming(false);
    let delivered = 0;
    let expected = notices.waiting;
    try {
      // One press of the server sends a few; it is asked again while more can be tried.
      for (let round = 0; round < 50; round++) {
        const result = (await post(
          "notice",
          JSON.stringify({ confirm: true, expected }),
        )) as unknown as NoticeSending;
        delivered += result.delivered;
        setNotices(result);
        setSending(delivered);
        if (!result.ready) break;
        expected = result.waiting;
      }
    } catch (problem) {
      setSendError(failure(problem));
      setSending(delivered);
      await refreshNotices();
    } finally {
      setBusy("");
      setReload((value) => value + 1);
    }
  }
  async function erase() {
    if (busy || !eraseAgreed || !eraseEmail.trim()) return;
    setBusy("erase");
    setEraseNote(null);
    try {
      await post("erase", JSON.stringify({ email: eraseEmail.trim(), confirm: true }));
      setEraseNote({ text: "Pretprijava je obrisana.", bad: false });
      setEraseEmail("");
      setEraseAgreed(false);
      await refreshNotices();
    } catch (problem) {
      setEraseNote({ text: failure(problem), bad: true });
    } finally {
      setBusy("");
    }
  }

  const plan = check && check.status !== "invalid" ? check.plan : null;
  const problems = check?.status === "invalid" ? check.problems : [];
  const done = run && "lines" in run ? run : null;
  const failedAt = done?.lines.find((line) => line.result === "failed")?.number;
  const planned = check && check.status !== "invalid" ? check.mails : [];
  const over = plan?.lines.filter((line) => line.overPackage).map((line) => line.number) ?? [];
  // The number of each record of the chosen file, to name a waiting e-mail by its rows.
  const rowOf = new Map(plan?.lines.map((line) => [line.sourceId, line.number]) ?? []);
  const rows = (mail: NoticePreview) => {
    const numbers = mail.numbers.length
      ? mail.numbers
      : mail.sourceIds.flatMap((id) => rowOf.get(id) ?? []);
    return numbers.length
      ? `Email za red ${numbers.join(", ")} · ${mail.name}`
      : `Email · ${mail.name}`;
  };
  const shown = (count: number | undefined) => (count === undefined ? "—" : groupDigits(count));
  return (
    <AdminScreen design="preregistrations">
      <p className={panel.lead}>
        Svaka osoba iz datoteke dobija odobren nalog i objavljenu djelatnost. Do otvaranja
        djelatnosti vidi samo administracija i niko drugi ne ulazi.
      </p>
      <div className={panel.halves}>
        <div>
          <section className={panel.card}>
            <h2 className={panel.cardTitle}>Uvoz</h2>
            <label className={content.hint} htmlFor="pretprijave-file">
              Pripremljena JSON datoteka
            </label>
            <FilePicker
              id="pretprijave-file"
              accept="application/json,.json"
              disabled={busy !== "" || Boolean(fixture)}
              fileName={fileName}
              onChange={(event) => void choose(event.target.files?.[0])}
            />
            {busy === "check" && (
              <p className={content.hint} role="status">
                Provjeravamo datoteku…
              </p>
            )}
            {error && (
              <p className={panel.error} role="alert">
                {error}
                {checkAgain && (
                  <button
                    type="button"
                    disabled={busy !== ""}
                    onClick={() => void choose(checkAgain)}
                  >
                    Pokušaj ponovo
                  </button>
                )}
              </p>
            )}
            {problems.length > 0 && (
              <>
                <p className={panel.error} role="alert">
                  Datoteka nije prihvaćena. Ništa nije upisano.
                </p>
                <ul className={styles.plain}>
                  {problems.map((problem) => (
                    <li key={`${problem.record}:${problem.field}:${problem.code}`}>
                      {problem.record !== null && <b>Zapis {problem.record}: </b>}
                      {problemText[problem.code]} {problem.field && <code>{problem.field}</code>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {plan && !done && (
            <>
              {plan.blocked && (
                <p className={panel.error} role="alert">
                  Uvoz nije moguć dok se označeni zapisi ne isprave. Ništa nije upisano.
                </p>
              )}
              <PanelGroup title="Šta bi uvoz napravio">
                <PanelFact label="Zapisa u datoteci">{plan.counts.records}</PanelFact>
                <PanelFact label="Novi nalozi">{plan.counts.accounts}</PanelFact>
                <PanelFact label="Nove djelatnosti (objavljene)">
                  {plan.counts.businesses}
                </PanelFact>
                <PanelFact label="Nove kategorije">{plan.counts.categories}</PanelFact>
                <PanelFact label="Već uvezeno">{plan.counts.already}</PanelFact>
                <PanelFact label="Dopunjeno (ranije uvezeno)">{plan.counts.upgraded}</PanelFact>
                {plan.counts.unpublishable > 0 && (
                  <PanelFact label="Ne može se objaviti">{plan.counts.unpublishable}</PanelFact>
                )}
                <PanelFact label="Dobit će obavijest">{plan.counts.notify}</PanelFact>
                <PanelFact label="Obavijest zadržana">{plan.counts.held}</PanelFact>
                <PanelFact label="Iznad Basic članarine">{over.length}</PanelFact>
              </PanelGroup>
              {over.length > 0 && (
                <p className={panel.note} role="status">
                  Basic dozvoljava jednu djelatnost. Redovi iznad toga: {over.join(", ")}. Uvoz ih
                  ne skriva i ne izostavlja; odluka je tvoja.
                </p>
              )}
              <PanelSection title="Zapisi" count={plan.lines.length}>
                <PanelList>
                  {plan.lines.map((line) => (
                    <PanelItem
                      key={line.sourceId}
                      title={
                        <>
                          {line.number}. <bdi>{line.title}</bdi>
                        </>
                      }
                      sub={
                        <span className={panel.wrap}>
                          <bdi>{line.owner}</bdi> ·{" "}
                          <span
                            className={line.state === "unpublishable" ? panel.tone : undefined}
                            data-tone="warn"
                          >
                            {lineState(line)}
                          </span>
                          {line.newCategories.map((name) => (
                            <span key={name}>
                              {" "}
                              · Nova kategorija: <bdi>{name}</bdi>
                            </span>
                          ))}
                          {line.notice === "hold" && " · Obavijest zadržana"}
                          {line.overPackage && (
                            <span className={panel.tone} data-tone="warn">
                              {" "}
                              · Više djelatnosti nego što članarina dozvoljava
                            </span>
                          )}
                          {line.gaps.length > 0 &&
                            ` · Treba dopuniti: ${line.gaps.map((gap) => businessGapLabel[gap]).join(", ")}`}
                          {line.problems.map((code) => (
                            <span key={code} className={panel.tone} data-tone="danger">
                              {" "}
                              · {problemText[code]}
                            </span>
                          ))}
                        </span>
                      }
                      end={
                        line.problems.length ? (
                          <span className={panel.tone} data-tone="danger">
                            Problem
                          </span>
                        ) : line.state === "already" ||
                          line.state === "erased" ||
                          line.state === "unpublishable" ? (
                          "Preskače se"
                        ) : (
                          <span className={panel.tone} data-tone="accent">
                            Spremno
                          </span>
                        )
                      }
                    />
                  ))}
                </PanelList>
              </PanelSection>
              {planned.length > 0 && (
                <section className={panel.card}>
                  <h2 className={panel.cardTitle}>Email po redu</h2>
                  <p className={content.hint}>
                    Ovako bi glasio email svakoj osobi iz datoteke. Uvoz ga ne šalje; šalješ ga ti
                    poslije.
                  </p>
                  {planned.map((mail) => (
                    <MailPreview key={mail.email} mail={mail} label={rows(mail)} />
                  ))}
                </section>
              )}
              {!plan.blocked && (
                <section className={panel.card} aria-label="Pokretanje uvoza">
                  <label className={content.check}>
                    <input
                      type="checkbox"
                      checked={agreed}
                      disabled={busy !== "" || Boolean(fixture)}
                      onChange={(event) => setAgreed(event.target.checked)}
                    />
                    <span>
                      Potvrđujem uvoz. Novih odobrenih naloga: {plan.counts.accounts}. Novih
                      objavljenih djelatnosti: {plan.counts.businesses}. Do otvaranja ih vidi samo
                      administracija.
                      {plan.counts.upgraded > 0 &&
                        ` Ranije uvezenih koje se sada objavljuju: ${plan.counts.upgraded}.`}
                    </span>
                  </label>
                  <div className={content.actions}>
                    <button
                      className={panel.main}
                      type="button"
                      disabled={busy !== "" || !agreed || !file}
                      aria-busy={busy === "run"}
                      onClick={() => void start()}
                    >
                      {busy === "run" ? "Uvoz je u toku…" : "Pokreni uvoz"}
                    </button>
                  </div>
                  <p className={content.hint}>Uvoz ne šalje nijedan email.</p>
                </section>
              )}
            </>
          )}

          {done && (
            <>
              <p
                className={done.status === "stopped" ? panel.error : panel.done}
                role={done.status === "stopped" ? "alert" : "status"}
              >
                {done.status === "stopped"
                  ? `Uvoz je stao na zapisu ${failedAt ?? 0}. Raniji zapisi su sačuvani; pokreni istu datoteku ponovo.`
                  : "Uvoz je završen."}
              </p>
              <PanelSection title="Rezultat uvoza" count={done.lines.length}>
                <PanelList>
                  {done.lines.map((line) => {
                    const failed = line.result === "failed" || line.result === "skipped";
                    return (
                      <PanelItem
                        key={line.number}
                        title={
                          <>
                            {line.number}. <bdi>{line.title}</bdi>
                          </>
                        }
                        sub={
                          <span className={panel.wrap}>
                            <bdi>{line.owner}</bdi> · {resultText[line.result]}
                          </span>
                        }
                        end={
                          failed || written(line.result) ? (
                            <span className={panel.tone} data-tone={failed ? "danger" : "accent"}>
                              {failed ? "Nije upisano" : "Upisano"}
                            </span>
                          ) : (
                            "Preskočeno"
                          )
                        }
                      />
                    );
                  })}
                </PanelList>
              </PanelSection>
            </>
          )}
        </div>

        <div>
          <PanelGroup title="Obavijest pretprijavljenima">
            <PanelItem title="Čekaju obavijest" end={shown(notices?.waiting)} />
            <PanelItem title="Poslano" end={shown(notices?.sent)} />
            <PanelItem title="Zadržano u datoteci" end={shown(notices?.held)} />
            <PanelItem
              icon={phEye}
              title="Pogledaj email"
              href={`${adminMailPath}?primjer=preregistration`}
            />
          </PanelGroup>
          <section className={panel.card}>
            <h2 className={panel.cardTitle}>Slanje</h2>
            {waiting && waiting.length > 0 && (
              <>
                <p className={content.hint}>Tačan tekst svakog emaila koji čeka slanje:</p>
                {waiting.map((mail) => (
                  <MailPreview key={mail.email} mail={mail} label={rows(mail)} />
                ))}
              </>
            )}
            {!confirming ? (
              <div className={content.actions}>
                <button
                  className={panel.main}
                  type="button"
                  disabled={busy !== "" || !notices?.waiting || Boolean(fixture)}
                  aria-busy={busy === "send"}
                  onClick={() => {
                    setSending(null);
                    setSendError("");
                    setConfirming(true);
                  }}
                >
                  {busy === "send" ? "Šaljemo…" : "Pošalji obavijest pretprijavljenima"}
                </button>
              </div>
            ) : (
              <>
                <p className={content.words} role="alert">
                  Email će dobiti {counted(notices?.waiting ?? 0, ["osoba", "osobe", "osoba"])}.
                  Poslan email se ne može povući. Svaka osoba ga dobija jednom.
                </p>
                <div className={content.actions}>
                  <button className={panel.main} type="button" onClick={() => void send()}>
                    Pošalji na {counted(notices?.waiting ?? 0, ["adresu", "adrese", "adresa"])}
                  </button>
                  <button
                    className={panel.quiet}
                    type="button"
                    onClick={() => setConfirming(false)}
                  >
                    Odustani
                  </button>
                </div>
              </>
            )}
            {(sending !== null || Boolean(notices?.failed.length)) && (
              <p className={content.hint} role="status">
                {sending !== null && `Poslano sada: ${sending}. `}
                {notices && notices.failed.length > 0 && `Nije poslano: ${notices.failed.length}.`}
              </p>
            )}
            {notices && notices.failed.length > 0 && (
              <ul className={styles.plain}>
                {notices.failed.map((person) => (
                  <li key={person.email}>
                    <bdi>{person.name}</bdi> · <bdi>{person.email}</bdi>
                  </li>
                ))}
              </ul>
            )}
            {sendError && (
              <p className={panel.error} role="alert">
                {sendError}
              </p>
            )}
            {!notices && (
              <p className={panel.error} role="alert">
                Brojevi trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.
              </p>
            )}
          </section>

          <section className={panel.card}>
            <details className={styles.erase}>
              <summary>Obriši pretprijavu na zahtjev</summary>
              <div className={content.form}>
                <p className={content.hint}>
                  Za osobu koja je pisala podršci prije nego što je ušla u aplikaciju: briše se njen
                  nalog i njena djelatnost. Brisanje je trajno.
                </p>
                <label className={panel.field}>
                  <span>Email adresa iz pretprijave</span>
                  <input
                    className={panel.input}
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    dir="ltr"
                    maxLength={254}
                    value={eraseEmail}
                    disabled={Boolean(fixture)}
                    onChange={(event) => setEraseEmail(event.target.value)}
                  />
                </label>
                <label className={content.check}>
                  <input
                    type="checkbox"
                    checked={eraseAgreed}
                    disabled={Boolean(fixture)}
                    onChange={(event) => setEraseAgreed(event.target.checked)}
                  />
                  Potvrđujem trajno brisanje ove pretprijave.
                </label>
                <button
                  className={panel.danger}
                  type="button"
                  disabled={busy !== "" || !eraseAgreed || !eraseEmail.trim()}
                  aria-busy={busy === "erase"}
                  onClick={() => void erase()}
                >
                  Trajno obriši pretprijavu
                </button>
                {eraseNote && (
                  <p
                    className={eraseNote.bad ? panel.error : panel.done}
                    role={eraseNote.bad ? "alert" : "status"}
                  >
                    {eraseNote.text}
                  </p>
                )}
              </div>
            </details>
          </section>
        </div>
      </div>
    </AdminScreen>
  );
}
