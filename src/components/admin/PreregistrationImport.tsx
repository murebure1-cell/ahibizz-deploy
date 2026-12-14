"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminMailPath } from "../../lib/admin-navigation";
import { businessGapLabel } from "../../lib/business-completeness";
import { bosnianForm, msg } from "../../lib/i18n/translate";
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
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { AdminScreen, AdminTable, kit, Note, State } from "./AdminKit";
import styles from "./preregistration-import.module.css";
import { AdminRequestError, adminActorRequest, responseData } from "./responses";
import look from "./steps.module.css";

const problemText: Record<PreregistrationProblem["code"], string> = {
  FILE_TOO_LARGE: msg("Datoteka je veća od 12 MB."),
  INVALID_FILE: msg("Ovo nije pripremljena datoteka pretprijava."),
  INVALID_RECORD: msg("Zapis nema očekivana polja."),
  INVALID_FIELD: msg("Polje nije ispravno."),
  INVALID_LOGO: msg("Logo nije ispravna slika."),
  DUPLICATE_SOURCE: msg("Isti zapis stoji dvaput."),
  OWNER_MISMATCH: msg("Ista email adresa stoji s drugim imenom ili drugom odlukom o obavijesti."),
  DUPLICATE_BUSINESS: msg("Ista osoba ima dvije djelatnosti istog naziva."),
  ACCOUNT_SUSPENDED: msg("Nalog s ovom adresom je suspendovan."),
  ACCOUNT_NOT_PERSONAL: msg("Ova adresa pripada administraciji."),
  ACCOUNT_UNCONFIRMED: msg(
    "Nalog s ovom adresom već postoji, a adresa nije potvrđena. Osoba je prvo potvrđuje, ili zapis izostavi iz datoteke.",
  ),
  SOURCE_OTHER_ACCOUNT: msg("Ovaj zapis je već uvezen na drugu email adresu."),
  CATEGORY_CONFLICT: msg("Kategorija se ne može jednoznačno odrediti."),
  LOGO_UNREADABLE: msg("Logo se ne može obraditi."),
};
const resultText: Record<RunLine["result"], string> = {
  created: msg("Napravljen nalog i djelatnost"),
  attached: msg("Djelatnost dodana postojećem nalogu"),
  already: msg("Već uvezeno"),
  erased: msg("Obrisano na zahtjev"),
  upgraded: msg("Objavljeno"),
  unpublishable: msg("Ranije uvezeno · nacrt se ne može objaviti"),
  failed: msg("Nije upisano"),
  skipped: msg("Nije obrađeno"),
};

function written(result: RunLine["result"]) {
  return result === "created" || result === "attached" || result === "upgraded";
}

/** How long the server may take to check a file before the check is offered again. */
const checkTimeoutMs = 30_000;

function failure(error: unknown): string {
  const code = error instanceof AdminRequestError ? error.code : "";
  const status = error instanceof AdminRequestError ? error.status : 0;
  if (status === 401) return msg("Prijava više nije dostupna. Prijavi se ponovo.");
  if (status === 403) return msg("Nemaš pristup ovoj radnji.");
  if (status === 413) return problemText.FILE_TOO_LARGE;
  if (status === 429) return msg("Previše pokušaja. Pokušaj ponovo za nekoliko minuta.");
  if (code === "RECIPIENTS_CHANGED")
    return msg("Broj primalaca se promijenio. Provjeri novi broj i potvrdi ponovo.");
  if (code === "APP_OPEN") return msg("Aplikacija je otvorena, pa se ova obavijest više ne šalje.");
  if (code === "PREREGISTRATION_NOT_FOUND") return msg("Nema pretprijave s tom email adresom.");
  if (code === "ACCOUNT_IN_USE")
    return msg("Ovaj nalog je već u upotrebi. Briše se kroz zahtjev iz samog naloga.");
  return msg("Radnja nije uspjela. Ništa nije potvrđeno; provjeri i pokušaj ponovo.");
}

function lineState(line: PlanLine): string {
  if (line.state === "already") return msg("Već uvezeno");
  if (line.state === "erased") return msg("Obrisano na zahtjev");
  if (line.state === "upgraded") return msg("Ranije uvezeno · bit će objavljeno");
  if (line.state === "unpublishable") return msg("Ranije uvezeno · nacrt se ne može objaviti");
  if (!line.createsBusiness) return msg("Nalog već ima ovu djelatnost");
  return line.state === "create"
    ? msg("Novi nalog i djelatnost")
    : msg("Djelatnost uz postojeći nalog");
}

/** One e-mail exactly as its person would read it, folded until asked for. */
function MailPreview({ mail, label }: { mail: NoticePreview; label: string }) {
  return (
    <details className={styles.mail}>
      <summary>{label}</summary>
      <p className={styles.mailTo}>
        <span dir="auto">{mail.name}</span> · <span dir="ltr">{mail.email}</span>
      </p>
      <p className={styles.mailSubject} lang="bs">
        {mail.subject}
      </p>
      {mail.lines.map((line) => (
        <p key={line} lang="bs" dir="auto">
          {line}
        </p>
      ))}
    </details>
  );
}

/**
 * Pre-registrations, for the administration: choose the prepared file and see what it would
 * create, run the import, then send the one e-mail to the people it brought in. Each step is
 * asked for by a press of its own and confirmed on the page, never in a browser dialog. The
 * screen is not drawn on the canvas yet; it is built from the list screens' own rows.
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
  const { t } = useI18n();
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
      setEraseNote({ text: msg("Pretprijava je obrisana."), bad: false });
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
      ? `${t("Email za red {rows}", { rows: numbers.join(", ") })} · ${mail.name}`
      : `${t("Email")} · ${mail.name}`;
  };
  const tiles = (items: [string, number | string][]) => (
    <div className={look.tiles}>
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
  return (
    <AdminScreen
      title={t("Pretprijave")}
      backHref="/administracija"
      backLabel={t("Nazad")}
      design="preregistrations"
    >
      <div className={look.steps}>
        <section
          className={look.step}
          data-current={!done || undefined}
          data-done={done?.status === "done" || undefined}
          aria-labelledby="pretprijave-datoteka"
        >
          <i className={look.number} aria-hidden="true">
            1
          </i>
          <div>
            <h2 id="pretprijave-datoteka">{t("Uvoz pretprijava")}</h2>
            <p>
              {t(
                "Svaka osoba iz datoteke dobija odobren nalog i objavljenu djelatnost. Do otvaranja djelatnosti vidi samo administracija i niko drugi ne ulazi.",
              )}
            </p>
            <div className={look.body}>
              <label className={look.file} htmlFor="pretprijave-file">
                <Icon name="doc" />
                <div>
                  <b dir="auto">{fileName || t("Pripremljena JSON datoteka")}</b>
                  <small>
                    {fileName ? t("Pripremljena JSON datoteka") : t("Izaberi datoteku s računara.")}
                  </small>
                </div>
                <input
                  id="pretprijave-file"
                  type="file"
                  accept="application/json,.json"
                  disabled={busy !== "" || Boolean(fixture)}
                  onChange={(event) => void choose(event.target.files?.[0])}
                />
                <span className={kit.textLink}>
                  {fileName ? t("Izaberi drugu") : t("Izaberi datoteku")}
                </span>
              </label>
              {busy === "check" && (
                <p role="status" className={kit.quiet}>
                  {t("Provjeravamo datoteku…")}
                </p>
              )}
              {error && (
                <Note tone="error" icon="warning" role="alert">
                  {t(error)}
                  {checkAgain && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className={kit.textLink}
                        disabled={busy !== ""}
                        onClick={() => void choose(checkAgain)}
                      >
                        {t("Pokušaj ponovo")}
                      </button>
                    </>
                  )}
                </Note>
              )}

              {problems.length > 0 && (
                <>
                  <Note tone="error" icon="warning" role="alert">
                    {t("Datoteka nije prihvaćena. Ništa nije upisano.")}
                  </Note>
                  <ul className={styles.problems}>
                    {problems.map((problem) => (
                      <li key={`${problem.record}:${problem.field}:${problem.code}`}>
                        {problem.record !== null && (
                          <b>{t("Zapis {number}:", { number: problem.record })} </b>
                        )}
                        {t(problemText[problem.code])}{" "}
                        {problem.field && <code>{problem.field}</code>}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {plan && !done && (
                <>
                  {plan.blocked && (
                    <Note tone="error" icon="warning" role="alert">
                      {t("Uvoz nije moguć dok se označeni zapisi ne isprave. Ništa nije upisano.")}
                    </Note>
                  )}
                  <h3>{t("Šta bi uvoz napravio")}</h3>
                  {tiles([
                    [t("Zapisa u datoteci"), plan.counts.records],
                    [t("Novi nalozi"), plan.counts.accounts],
                    [t("Nove djelatnosti (objavljene)"), plan.counts.businesses],
                    [t("Nove kategorije"), plan.counts.categories],
                    [t("Već uvezeno"), plan.counts.already],
                    [t("Dopunjeno (ranije uvezeno)"), plan.counts.upgraded],
                    ...(plan.counts.unpublishable > 0
                      ? ([[t("Ne može se objaviti"), plan.counts.unpublishable]] as [
                          string,
                          number,
                        ][])
                      : []),
                    [t("Dobit će obavijest"), plan.counts.notify],
                    [t("Obavijest zadržana"), plan.counts.held],
                    [t("Iznad Basic članarine"), over.length],
                  ])}
                  {over.length > 0 && (
                    <Note tone="wait" icon="warning" role="status">
                      {t(
                        "Basic dozvoljava jednu djelatnost. Redovi iznad toga: {rows}. Uvoz ih ne skriva i ne izostavlja; odluka je tvoja.",
                        { rows: over.join(", ") },
                      )}
                    </Note>
                  )}
                  <h3>{t("Zapisi")}</h3>
                  <AdminTable
                    label={t("Zapisi")}
                    columns={[
                      { label: t("Zapis") },
                      { label: t("Šta se radi") },
                      { label: t("Stanje") },
                    ]}
                    rows={plan.lines.map((line) => ({
                      key: line.sourceId,
                      name: line.title,
                      first: (
                        <div className={kit.whoText}>
                          <b dir="auto">
                            {line.number}. {line.title}
                          </b>
                          <span dir="auto">{line.owner}</span>
                        </div>
                      ),
                      cells: [
                        [
                          <span key="d">
                            <span
                              className={line.state === "unpublishable" ? styles.warn : undefined}
                            >
                              {t(lineState(line))}
                            </span>
                            {line.newCategories.map((name) => (
                              <span key={name} dir="auto">
                                {" · "}
                                {t("Nova kategorija: {name}", { name })}
                              </span>
                            ))}
                            {line.notice === "hold" && <> · {t("Obavijest zadržana")}</>}
                            {line.overPackage && (
                              <span className={styles.warn}>
                                {" · "}
                                {t("Više djelatnosti nego što članarina dozvoljava")}
                              </span>
                            )}
                            {line.gaps.length > 0 && (
                              <>
                                {" · "}
                                {t("Treba dopuniti: {list}", {
                                  list: line.gaps.map((gap) => t(businessGapLabel[gap])).join(", "),
                                })}
                              </>
                            )}
                            {line.problems.map((code) => (
                              <span key={code} className={styles.bad}>
                                {" · "}
                                {t(problemText[code])}
                              </span>
                            ))}
                          </span>,
                          t("Šta se radi"),
                        ],
                        [
                          line.problems.length ? (
                            <State key="s" tone="error">
                              {t("Problem")}
                            </State>
                          ) : line.state === "already" ||
                            line.state === "erased" ||
                            line.state === "unpublishable" ? (
                            <State key="s" tone="wait">
                              {t("Preskače se")}
                            </State>
                          ) : (
                            <State key="s" tone="ok">
                              {t("Spremno")}
                            </State>
                          ),
                          t("Stanje"),
                        ],
                      ],
                    }))}
                  />
                  {planned.length > 0 && (
                    <section aria-labelledby="pretprijave-emailovi" className={look.body}>
                      <h3 id="pretprijave-emailovi">{t("Email po redu")}</h3>
                      <p className={kit.quiet}>
                        {t(
                          "Ovako bi glasio email svakoj osobi iz datoteke. Uvoz ga ne šalje; šalješ ga ti u drugom koraku.",
                        )}
                      </p>
                      {planned.map((mail) => (
                        <MailPreview key={mail.email} mail={mail} label={rows(mail)} />
                      ))}
                    </section>
                  )}
                  {!plan.blocked && (
                    <section className={look.body} aria-label={t("Pokretanje uvoza")}>
                      <label className={styles.tick}>
                        <input
                          type="checkbox"
                          checked={agreed}
                          disabled={busy !== "" || Boolean(fixture)}
                          onChange={(event) => setAgreed(event.target.checked)}
                        />
                        <span>
                          {t(
                            "Potvrđujem uvoz. Novih odobrenih naloga: {accounts}. Novih objavljenih djelatnosti: {businesses}. Do otvaranja ih vidi samo administracija.",
                            {
                              accounts: plan.counts.accounts,
                              businesses: plan.counts.businesses,
                            },
                          )}
                          {plan.counts.upgraded > 0 && (
                            <>
                              {" "}
                              {t("Ranije uvezenih koje se sada objavljuju: {count}.", {
                                count: plan.counts.upgraded,
                              })}
                            </>
                          )}
                        </span>
                      </label>
                      <div className={`${look.actions} ${styles.split}`}>
                        <p className={kit.quiet}>{t("Uvoz ne šalje nijedan email.")}</p>
                        <button
                          className="button button-ink"
                          type="button"
                          disabled={busy !== "" || !agreed || !file}
                          aria-busy={busy === "run"}
                          onClick={() => void start()}
                        >
                          {busy === "run" ? t("Uvoz je u toku…") : t("Pokreni uvoz")}
                        </button>
                      </div>
                    </section>
                  )}
                </>
              )}

              {done && (
                <>
                  <Note
                    tone={done.status === "stopped" ? "error" : "ok"}
                    icon={done.status === "stopped" ? "warning" : "check"}
                    role={done.status === "stopped" ? "alert" : "status"}
                  >
                    {done.status === "stopped"
                      ? t(
                          "Uvoz je stao na zapisu {number}. Raniji zapisi su sačuvani; pokreni istu datoteku ponovo.",
                          { number: failedAt ?? 0 },
                        )
                      : t("Uvoz je završen.")}
                  </Note>
                  <h3>{t("Rezultat uvoza")}</h3>
                  <AdminTable
                    label={t("Rezultat uvoza")}
                    columns={[
                      { label: t("Zapis") },
                      { label: t("Rezultat") },
                      { label: t("Stanje") },
                    ]}
                    rows={done.lines.map((line) => ({
                      key: String(line.number),
                      name: line.title,
                      first: (
                        <div className={kit.whoText}>
                          <b dir="auto">
                            {line.number}. {line.title}
                          </b>
                          <span dir="auto">{line.owner}</span>
                        </div>
                      ),
                      cells: [
                        [t(resultText[line.result]), t("Rezultat")],
                        [
                          <State
                            key="s"
                            tone={
                              line.result === "failed" || line.result === "skipped"
                                ? "error"
                                : written(line.result)
                                  ? "ok"
                                  : "wait"
                            }
                          >
                            {line.result === "failed" || line.result === "skipped"
                              ? t("Nije upisano")
                              : written(line.result)
                                ? t("Upisano")
                                : t("Preskočeno")}
                          </State>,
                          t("Stanje"),
                        ],
                      ],
                    }))}
                  />
                </>
              )}
            </div>
          </div>
        </section>

        <section
          className={look.step}
          data-current={Boolean(done) || undefined}
          aria-labelledby="pretprijave-obavijest"
        >
          <i className={look.number} aria-hidden="true">
            2
          </i>
          <div>
            <h2 id="pretprijave-obavijest">{t("Obavijest pretprijavljenima")}</h2>
            <p>
              {t(
                "Ovako bi glasio email svakoj osobi iz datoteke. Uvoz ga ne šalje; šalješ ga ti u drugom koraku.",
              )}
            </p>
            <section className={look.body} aria-label={t("Slanje obavijesti")}>
              {tiles([
                [t("Čekaju obavijest"), notices ? notices.waiting : "—"],
                [t("Poslano"), notices ? notices.sent : "—"],
                [t("Zadržano u datoteci"), notices ? notices.held : "—"],
              ])}
              {waiting && waiting.length > 0 && (
                <>
                  <p className={kit.quiet}>{t("Tačan tekst svakog emaila koji čeka slanje:")}</p>
                  {waiting.map((mail) => (
                    <MailPreview key={mail.email} mail={mail} label={rows(mail)} />
                  ))}
                </>
              )}
              {!confirming ? (
                <div className={`${look.actions} ${styles.split}`}>
                  <Link
                    className={kit.textLink}
                    href={`${adminMailPath}?primjer=preregistration`}
                    prefetch={false}
                  >
                    {t("Pogledaj email")}
                  </Link>
                  <button
                    className="button button-ink"
                    type="button"
                    disabled={busy !== "" || !notices?.waiting || Boolean(fixture)}
                    aria-busy={busy === "send"}
                    onClick={() => {
                      setSending(null);
                      setSendError("");
                      setConfirming(true);
                    }}
                  >
                    <Icon name="mail" />
                    {busy === "send" ? t("Šaljemo…") : t("Pošalji obavijest pretprijavljenima")}
                  </button>
                </div>
              ) : (
                <>
                  <Note tone="wait" icon="warning" role="alert">
                    {t(
                      bosnianForm(
                        notices?.waiting ?? 0,
                        msg(
                          "Email će dobiti {count} osoba. Poslan email se ne može povući. Svaka osoba ga dobija jednom.",
                        ),
                        msg(
                          "Email će dobiti {count} osobe. Poslan email se ne može povući. Svaka osoba ga dobija jednom.",
                        ),
                        msg(
                          "Email će dobiti {count} osoba. Poslan email se ne može povući. Svaka osoba ga dobija jednom.",
                        ),
                      ),
                      { count: notices?.waiting ?? 0 },
                    )}
                  </Note>
                  <div className={look.actions}>
                    <button className="button button-ink" type="button" onClick={() => void send()}>
                      {t(
                        bosnianForm(
                          notices?.waiting ?? 0,
                          msg("Pošalji na {count} adresu"),
                          msg("Pošalji na {count} adrese"),
                          msg("Pošalji na {count} adresa"),
                        ),
                        { count: notices?.waiting ?? 0 },
                      )}
                    </button>
                    <button className="button" type="button" onClick={() => setConfirming(false)}>
                      {t("Odustani")}
                    </button>
                  </div>
                </>
              )}
              {(sending !== null || Boolean(notices?.failed.length)) && (
                <p role="status" className={kit.quiet}>
                  {sending !== null && t("Poslano sada: {count}.", { count: sending })}
                  {notices && notices.failed.length > 0 && (
                    <> {t("Nije poslano: {count}.", { count: notices.failed.length })}</>
                  )}
                </p>
              )}
              {notices && notices.failed.length > 0 && (
                <ul className={styles.problems}>
                  {notices.failed.map((person) => (
                    <li key={person.email}>
                      <span dir="auto">{person.name}</span> · <span dir="ltr">{person.email}</span>
                    </li>
                  ))}
                </ul>
              )}
              {sendError && (
                <Note tone="error" icon="warning" role="alert">
                  {t(sendError)}
                </Note>
              )}
              {!notices && <p className={kit.quiet}>{t("Brojevi trenutno nisu dostupni.")}</p>}
            </section>
          </div>
        </section>

        <section className={look.step} aria-labelledby="pretprijave-brisanje">
          <i className={look.number} aria-hidden="true">
            <Icon name="trash" />
          </i>
          <div>
            <h2 id="pretprijave-brisanje">{t("Obriši pretprijavu na zahtjev")}</h2>
            <p>
              {t(
                "Za osobu koja je pisala podršci prije nego što je ušla u aplikaciju: briše se njen nalog i njena djelatnost. Brisanje je trajno.",
              )}
            </p>
            <div className={look.body}>
              <label className={kit.field} htmlFor="pretprijave-erase">
                <span className={kit.fieldLabel}>{t("Email adresa iz pretprijave")}</span>
                <input
                  id="pretprijave-erase"
                  className={`${kit.input} ${styles.email}`}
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
              <label className={styles.tick}>
                <input
                  type="checkbox"
                  checked={eraseAgreed}
                  disabled={Boolean(fixture)}
                  onChange={(event) => setEraseAgreed(event.target.checked)}
                />
                <span>{t("Potvrđujem trajno brisanje ove pretprijave.")}</span>
              </label>
              <div className={look.actions}>
                <button
                  className={`button ${kit.dangerOutline}`}
                  type="button"
                  disabled={busy !== "" || !eraseAgreed || !eraseEmail.trim()}
                  aria-busy={busy === "erase"}
                  onClick={() => void erase()}
                >
                  {t("Trajno obriši pretprijavu")}
                </button>
              </div>
              {eraseNote && (
                <Note
                  tone={eraseNote.bad ? "error" : "ok"}
                  icon={eraseNote.bad ? "warning" : "check"}
                  role={eraseNote.bad ? "alert" : "status"}
                >
                  {t(eraseNote.text)}
                </Note>
              )}
            </div>
          </div>
        </section>
      </div>
    </AdminScreen>
  );
}
