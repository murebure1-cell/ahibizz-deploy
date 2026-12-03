"use client";

import { useState } from "react";
import { adminMailPath } from "../../lib/admin-navigation";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import {
  type PlanLine,
  type PreregistrationProblem,
  preregistrationLimits,
} from "../../lib/preregistration-import";
import { timeoutSignal } from "../../lib/timeout-signal";
import type {
  NoticeSending,
  NoticeStatus,
  PreregistrationCheck,
  PreregistrationRun,
  RunLine,
} from "../../server/preregistration/service";
import { useI18n } from "../i18n/LocaleProvider";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import styles from "./preregistration-import.module.css";
import { AdminRequestError, adminActorRequest, responseData } from "./responses";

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
  failed: msg("Nije upisano"),
  skipped: msg("Nije obrađeno"),
};

/** How long the server may take to check a file before the check is offered again. */
const checkTimeoutMs = 30_000;

/** "1 novi nalog", "3 nova naloga", "5 novih naloga". */
function newAccounts(count: number) {
  return bosnianForm(
    count,
    msg("{count} novi nalog"),
    msg("{count} nova naloga"),
    msg("{count} novih naloga"),
  );
}
/** "1 nacrt djelatnosti", "3 nacrta djelatnosti". */
function businessDrafts(count: number) {
  return bosnianForm(
    count,
    msg("{count} nacrt djelatnosti"),
    msg("{count} nacrta djelatnosti"),
    msg("{count} nacrta djelatnosti"),
  );
}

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
  if (!line.createsBusiness) return msg("Nalog već ima ovu djelatnost");
  return line.state === "create"
    ? msg("Novi nalog i djelatnost")
    : msg("Djelatnost uz postojeći nalog");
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
  fixture?: { fileName: string; check?: PreregistrationCheck; run?: PreregistrationRun };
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
  const [sending, setSending] = useState<{
    delivered: number;
    failed: NoticeSending["failed"];
  } | null>(null);
  const [sendError, setSendError] = useState("");
  const [eraseEmail, setEraseEmail] = useState("");
  const [eraseAgreed, setEraseAgreed] = useState(false);
  const [eraseNote, setEraseNote] = useState<{ text: string; bad: boolean } | null>(null);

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
    const failed: NoticeSending["failed"] = [];
    let expected = notices.waiting;
    try {
      // One press of the server sends a few; it is asked again while more can be tried.
      for (let round = 0; round < 50; round++) {
        const result = (await post(
          "notice",
          JSON.stringify({ confirm: true, expected }),
        )) as unknown as NoticeSending;
        delivered += result.delivered;
        failed.push(...result.failed);
        setNotices({ waiting: result.waiting, sent: result.sent, held: result.held });
        setSending({ delivered, failed: [...failed] });
        if (!result.ready || !result.delivered) break;
        expected = result.waiting;
      }
    } catch (problem) {
      setSendError(failure(problem));
      setSending({ delivered, failed });
      await refreshNotices();
    } finally {
      setBusy("");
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
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="preregistrations">
      <ScreenBar title={t("Pretprijave")} backHref="/administracija" backLabel={t("Nazad")} />
      <p className={rowStyles.lead}>
        {t(
          "Svaka osoba iz datoteke dobija nalog i svoju djelatnost kao nacrt. Ništa se ne objavljuje i niko ne ulazi prije otvaranja.",
        )}
      </p>

      <section className={styles.panel} aria-labelledby="pretprijave-datoteka">
        <h2 id="pretprijave-datoteka">{t("1. Uvoz")}</h2>
        <label htmlFor="pretprijave-file">{t("Pripremljena JSON datoteka")}</label>
        <input
          id="pretprijave-file"
          type="file"
          accept="application/json,.json"
          disabled={busy !== "" || Boolean(fixture)}
          onChange={(event) => void choose(event.target.files?.[0])}
        />
        {fileName && <p dir="auto">{fileName}</p>}
        {busy === "check" && <p role="status">{t("Provjeravamo datoteku…")}</p>}
      </section>
      {error && (
        <div className={styles.notice} data-bad="" role="alert">
          <p>{t(error)}</p>
          {checkAgain && (
            <button
              type="button"
              className={styles.retry}
              disabled={busy !== ""}
              onClick={() => void choose(checkAgain)}
            >
              {t("Pokušaj ponovo")}
            </button>
          )}
        </div>
      )}

      {problems.length > 0 && (
        <>
          <p className={styles.notice} data-bad="" role="alert">
            {t("Datoteka nije prihvaćena. Ništa nije upisano.")}
          </p>
          <ul className={styles.problems}>
            {problems.map((problem) => (
              <li key={`${problem.record}:${problem.field}:${problem.code}`}>
                {problem.record !== null && (
                  <b>{t("Zapis {number}:", { number: problem.record })} </b>
                )}
                {t(problemText[problem.code])} {problem.field && <code>{problem.field}</code>}
              </li>
            ))}
          </ul>
        </>
      )}

      {plan && !done && (
        <>
          {plan.blocked && (
            <p className={styles.notice} data-bad="" role="alert">
              {t("Uvoz nije moguć dok se označeni zapisi ne isprave. Ništa nije upisano.")}
            </p>
          )}
          <RowGroup title={t("Šta bi uvoz napravio")}>
            <Row title={t("Zapisa u datoteci")} value={String(plan.counts.records)} />
            <Row title={t("Novi nalozi")} value={String(plan.counts.accounts)} />
            <Row title={t("Nove djelatnosti (nacrti)")} value={String(plan.counts.businesses)} />
            <Row title={t("Nove kategorije")} value={String(plan.counts.categories)} />
            <Row title={t("Već uvezeno")} value={String(plan.counts.already)} />
            <Row title={t("Dobit će obavijest")} value={String(plan.counts.notify)} />
            <Row title={t("Obavijest zadržana")} value={String(plan.counts.held)} />
          </RowGroup>
          <RowGroup title={t("Zapisi")}>
            {plan.lines.map((line) => (
              <Row
                key={line.sourceId}
                title={
                  <span dir="auto">
                    {line.number}. {line.title}
                  </span>
                }
                sub={
                  <>
                    <span dir="auto">{line.owner}</span> · {t(lineState(line))}
                    {line.newCategories.map((name) => (
                      <span key={name} dir="auto">
                        {" · "}
                        {t("Nova kategorija: {name}", { name })}
                      </span>
                    ))}
                    {line.notice === "hold" && <> · {t("Obavijest zadržana")}</>}
                    {line.overPackage && (
                      <> · {t("Više djelatnosti nego što članarina dozvoljava")}</>
                    )}
                    {line.problems.map((code) => (
                      <span key={code} className={styles.bad}>
                        {" · "}
                        {t(problemText[code])}
                      </span>
                    ))}
                  </>
                }
                end={
                  line.problems.length ? (
                    <RowPill kind="off">{t("Problem")}</RowPill>
                  ) : line.state === "already" || line.state === "erased" ? (
                    <RowPill kind="wait">{t("Preskače se")}</RowPill>
                  ) : (
                    <RowPill kind="ok">{t("Spremno")}</RowPill>
                  )
                }
              />
            ))}
          </RowGroup>
          {!plan.blocked && (
            <section className={styles.panel} aria-label={t("Pokretanje uvoza")}>
              <label className={styles.tick}>
                <input
                  type="checkbox"
                  checked={agreed}
                  disabled={busy !== "" || Boolean(fixture)}
                  onChange={(event) => setAgreed(event.target.checked)}
                />
                <span>
                  {t("Potvrđujem uvoz: {accounts} i {businesses}.", {
                    accounts: t(newAccounts(plan.counts.accounts), {
                      count: plan.counts.accounts,
                    }),
                    businesses: t(businessDrafts(plan.counts.businesses), {
                      count: plan.counts.businesses,
                    }),
                  })}
                </span>
              </label>
              <div className={styles.actions}>
                <button
                  className="button button-primary"
                  type="button"
                  disabled={busy !== "" || !agreed || !file}
                  aria-busy={busy === "run"}
                  onClick={() => void start()}
                >
                  {busy === "run" ? t("Uvoz je u toku…") : t("Pokreni uvoz")}
                </button>
              </div>
              <p>{t("Uvoz ne šalje nijedan email.")}</p>
            </section>
          )}
        </>
      )}

      {done && (
        <>
          <p
            className={styles.notice}
            data-bad={done.status === "stopped" ? "" : undefined}
            role={done.status === "stopped" ? "alert" : "status"}
          >
            {done.status === "stopped"
              ? t(
                  "Uvoz je stao na zapisu {number}. Raniji zapisi su sačuvani; pokreni istu datoteku ponovo.",
                  { number: failedAt ?? 0 },
                )
              : t("Uvoz je završen.")}
          </p>
          <RowGroup title={t("Rezultat uvoza")}>
            {done.lines.map((line) => (
              <Row
                key={line.number}
                title={
                  <span dir="auto">
                    {line.number}. {line.title}
                  </span>
                }
                sub={
                  <>
                    <span dir="auto">{line.owner}</span> · {t(resultText[line.result])}
                  </>
                }
                end={
                  <RowPill
                    kind={
                      line.result === "failed" || line.result === "skipped"
                        ? "off"
                        : line.result === "created" || line.result === "attached"
                          ? "ok"
                          : "wait"
                    }
                  >
                    {line.result === "failed" || line.result === "skipped"
                      ? t("Nije upisano")
                      : line.result === "created" || line.result === "attached"
                        ? t("Upisano")
                        : t("Preskočeno")}
                  </RowPill>
                }
              />
            ))}
          </RowGroup>
        </>
      )}

      <RowGroup title={t("2. Obavijest pretprijavljenima")}>
        <Row
          icon="mail"
          title={t("Čekaju obavijest")}
          value={notices ? String(notices.waiting) : "—"}
        />
        <Row icon="check" title={t("Poslano")} value={notices ? String(notices.sent) : "—"} />
        <Row
          icon="pause"
          title={t("Zadržano u datoteci")}
          value={notices ? String(notices.held) : "—"}
        />
        <Row
          icon="eye"
          title={t("Pogledaj email")}
          href={`${adminMailPath}?primjer=preregistration`}
        />
      </RowGroup>
      <section className={styles.panel} aria-label={t("Slanje obavijesti")}>
        {!confirming ? (
          <div className={styles.actions}>
            <button
              className="button button-primary"
              type="button"
              disabled={busy !== "" || !notices?.waiting || Boolean(fixture)}
              aria-busy={busy === "send"}
              onClick={() => {
                setSending(null);
                setSendError("");
                setConfirming(true);
              }}
            >
              {busy === "send" ? t("Šaljemo…") : t("Pošalji obavijest pretprijavljenima")}
            </button>
          </div>
        ) : (
          <>
            <p role="alert">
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
            </p>
            <div className={styles.actions}>
              <button className="button button-primary" type="button" onClick={() => void send()}>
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
        {sending && (
          <p role="status">
            {t("Poslano sada: {count}.", { count: sending.delivered })}
            {sending.failed.length > 0 && (
              <>
                {" "}
                {t("Nije poslano: {count}. Pokušaj ponovo za nekoliko minuta.", {
                  count: sending.failed.length,
                })}
              </>
            )}
          </p>
        )}
        {sending && sending.failed.length > 0 && (
          <ul className={styles.problems}>
            {sending.failed.map((person) => (
              <li key={person.email}>
                <span dir="auto">{person.name}</span> · <span dir="ltr">{person.email}</span>
              </li>
            ))}
          </ul>
        )}
        {sendError && (
          <p className={styles.bad} role="alert">
            {t(sendError)}
          </p>
        )}
        {!notices && <p>{t("Brojevi trenutno nisu dostupni.")}</p>}
      </section>

      <details className={`${styles.panel} ${styles.remove}`}>
        <summary>{t("Obriši pretprijavu na zahtjev")}</summary>
        <p>
          {t(
            "Za osobu koja je pisala podršci prije nego što je ušla u aplikaciju: briše se njen nalog i nacrt djelatnosti. Brisanje je trajno.",
          )}
        </p>
        <label htmlFor="pretprijave-erase">{t("Email adresa iz pretprijave")}</label>
        <input
          id="pretprijave-erase"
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
        <label className={styles.tick}>
          <input
            type="checkbox"
            checked={eraseAgreed}
            disabled={Boolean(fixture)}
            onChange={(event) => setEraseAgreed(event.target.checked)}
          />
          <span>{t("Potvrđujem trajno brisanje ove pretprijave.")}</span>
        </label>
        <div className={styles.actions}>
          <button
            className={`button ${styles.danger}`}
            type="button"
            disabled={busy !== "" || !eraseAgreed || !eraseEmail.trim()}
            aria-busy={busy === "erase"}
            onClick={() => void erase()}
          >
            {t("Trajno obriši pretprijavu")}
          </button>
        </div>
        {eraseNote && (
          <p
            className={eraseNote.bad ? styles.bad : undefined}
            role={eraseNote.bad ? "alert" : "status"}
          >
            {t(eraseNote.text)}
          </p>
        )}
      </details>
    </main>
  );
}
