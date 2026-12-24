"use client";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { blockedPeoplePath } from "../../lib/account-blocks";
import {
  type AccountChoices,
  type accountChoiceKeys,
  accountChoicesRequest,
} from "../../lib/account-choices";
import { exportParts } from "../../lib/account-export";
import { type ProfileVisibility, readProfileVisibility } from "../../lib/connections";
import { connectionAccountRequest, connectionRequest } from "../../lib/connections-client";
import { localDate, recentDay } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  type MessagePolicy,
  type MessagePolicyChange,
  type MessagePolicyView,
  messagePolicyError,
  messagePolicyNotice,
  messagePolicyRequest,
} from "../../lib/message-policy";
import { Icon, type IconName } from "../Icon";
import { useI18n, useT } from "../i18n/LocaleProvider";
import { DevicePush } from "../pwa/DevicePush";
import { Row, RowGroup, rowStyles } from "../ui/Rows";
import { Switch } from "../ui/Switch";
import styles from "./privacy.module.css";

/** Reads and changes the account's choices, keeping the last confirmed answer on screen. */
function useChoices(accountId: string) {
  const [choices, setChoices] = useState<AccountChoices | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    accountChoicesRequest(accountId, undefined, controller.signal)
      .then(setChoices)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [accountId]);
  const change = useCallback(
    async (next: Partial<AccountChoices>) => {
      if (busy) return;
      setBusy(true);
      setError(false);
      try {
        setChoices(await accountChoicesRequest(accountId, next));
      } catch {
        setError(true);
      } finally {
        setBusy(false);
      }
    },
    [accountId, busy],
  );
  return { choices, busy, error, change };
}

export function SwitchRow({
  icon,
  title,
  sub,
  checked,
  disabled,
  onChange,
}: {
  icon?: IconName;
  title: string;
  sub?: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className={rowStyles.row} data-two={sub ? "" : undefined}>
      {icon && <Icon name={icon} className={rowStyles.icon} />}
      <span className={rowStyles.text}>
        <span className={rowStyles.title}>{title}</span>
        {sub && <span className={rowStyles.sub}>{sub}</span>}
      </span>
      <Switch checked={checked} disabled={disabled} label={title} onChange={onChange} />
    </div>
  );
}

/** "Vidljivost profila" as drawn: public or hidden, then what others see. */
export function ProfileVisibilityScreen({ accountId }: { accountId: string }) {
  const t = useT();
  const { choices, busy, error, change } = useChoices(accountId);
  const [visibility, setVisibility] = useState<ProfileVisibility | null>(null),
    [saving, setSaving] = useState(false),
    /** The option just pressed, shown as chosen until the server answers. */
    [pending, setPending] = useState<boolean | null>(null),
    [notice, setNotice] = useState(""),
    [visibilityError, setVisibilityError] = useState(false);
  const load = useCallback(async () => {
    try {
      const data = await connectionAccountRequest(connectionRequest, accountId, "visibility");
      setVisibility(readProfileVisibility(data.visibility));
    } catch {
      setVisibilityError(true);
    }
  }, [accountId]);
  useEffect(() => {
    void load();
  }, [load]);
  async function choose(isPublic: boolean) {
    if (!visibility || saving || visibility.isPublic === isPublic) return;
    setSaving(true);
    setPending(isPublic);
    setNotice("");
    setVisibilityError(false);
    try {
      const data = await connectionAccountRequest(connectionRequest, accountId, "visibility", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPublic,
          expectedVersion: visibility.profileVersion,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const saved = readProfileVisibility(data.visibility);
      setVisibility(saved);
      setNotice(
        saved.isPublic ? msg("Profil je sada javno dostupan.") : msg("Profil je sada privatan."),
      );
    } catch {
      setVisibilityError(true);
      await load();
    } finally {
      setPending(null);
      setSaving(false);
    }
  }
  const options = [
    {
      value: true,
      title: t("Javan"),
      sub: t("Profil se vidi u pretrazi ljudi i na djelatnostima"),
    },
    { value: false, title: t("Skriven"), sub: t("Profil vidiš samo ti.") },
  ];
  return (
    <>
      <RowGroup>
        <fieldset className={styles.choice} disabled={!visibility || saving}>
          <legend className={styles.srOnly}>{t("Vidljivost profila")}</legend>
          {options.map((option) => (
            <label key={String(option.value)} className={rowStyles.row} data-two="">
              <input
                type="radio"
                name="vidljivost"
                checked={(pending ?? visibility?.isPublic) === option.value}
                onChange={() => void choose(option.value)}
              />
              <span className={styles.radio} aria-hidden="true" />
              <span className={rowStyles.text}>
                <span className={rowStyles.title}>{option.title}</span>
                <span className={rowStyles.sub}>{option.sub}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </RowGroup>
      <RowGroup title={t("Šta drugi vide")}>
        <SwitchRow
          icon="pin"
          title={t("Grad")}
          checked={choices?.showCity ?? true}
          disabled={!choices || busy}
          onChange={(showCity) => void change({ showCity })}
        />
        <SwitchRow
          icon="people"
          title={t("Broj prijatelja")}
          checked={choices?.showFriendCount ?? true}
          disabled={!choices || busy}
          onChange={(showFriendCount) => void change({ showFriendCount })}
        />
      </RowGroup>
      {(error || visibilityError) && (
        <p role="alert" className={styles.error}>
          {t("Promjena nije potvrđena. Pokušaj kasnije.")}
        </p>
      )}
      <p role="status" className={notice ? styles.note : styles.srOnly}>
        {notice && t(notice)}
      </p>
      <p className={styles.note}>{t("Djelatnosti su uvijek javne dok su objavljene.")}</p>
    </>
  );
}

const policyOptions: { value: MessagePolicy; title: string; sub: string }[] = [
  {
    value: "everyone",
    title: msg("Svi"),
    sub: msg("Svako ko je prijavljen može ti poslati poruku."),
  },
  {
    value: "allowed",
    title: msg("Samo osobe koje dopustim"),
    sub: msg("Ostali ti mogu poslati zahtjev, bez teksta poruke."),
  },
  { value: "nobody", title: msg("Niko"), sub: msg("Pišeš samo ti prva.") },
];
function personInitials(name: string) {
  return name
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("bs");
}
/** One person in a list: initials, the name with a quiet line, and what can be done at the end. */
function PersonRow({ name, sub, children }: { name: string; sub: string; children: ReactNode }) {
  return (
    <li className={`${rowStyles.row} ${styles.person}`} data-two="">
      <span className={styles.initials} aria-hidden="true">
        {personInitials(name)}
      </span>
      <span className={rowStyles.text}>
        <span className={rowStyles.title} dir="auto">
          {name}
        </span>
        <span className={rowStyles.sub}>{sub}</span>
      </span>
      {children}
    </li>
  );
}

/**
 * "Ko ti može pisati" as drawn: the switch for the options for sisters, the choice of who may
 * write, the requests, the allowed people, friends to add, and the way to the blocked people.
 * The choice is kept by the server with the switch on or off; the switch only shows it.
 */
export function MessagePolicyScreen({
  accountId,
  request = messagePolicyRequest,
}: {
  accountId: string;
  /** Only an isolated fixture injects this. */
  request?: typeof messagePolicyRequest;
}) {
  const { t, locale } = useI18n();
  const { choices, busy, error: choiceError, change } = useChoices(accountId);
  const [view, setView] = useState<MessagePolicyView | null>(null),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const writing = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    request(accountId, undefined, controller.signal)
      .then(setView)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(messagePolicyError(failure));
      });
    return () => controller.abort();
  }, [accountId, request]);
  async function save(next: MessagePolicyChange, done = "") {
    if (writing.current) return;
    writing.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      setView(await request(accountId, next));
      setNotice(done);
    } catch (failure) {
      setError(messagePolicyError(failure));
      // Another device may have answered meanwhile: show what is saved, not what was pressed.
      await request(accountId)
        .then(setView)
        .catch(() => {});
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  const act = (personId: string, action: "allow" | "decline" | "remove" | "add") =>
    void save({ personId, action }, messagePolicyNotice(action));
  const benefits = choices?.sistersBenefits ?? false;
  const limited = view !== null && view.policy !== "everyone";
  const today = new Date();
  return (
    <>
      <div className={styles.benefit}>
        <Icon name="sister" />
        <span className={rowStyles.text}>
          <span className={styles.benefitTitle}>{t("Pogodnosti za sestre")}</span>
          <span className={styles.benefitSub}>
            {benefits
              ? t("Uključeno. Nalog je isti za sve.")
              : t("Isključeno. Nalog je isti za sve.")}
          </span>
        </span>
        <Switch
          checked={benefits}
          disabled={!choices || busy}
          label={t("Pogodnosti za sestre")}
          onChange={(sistersBenefits) => void change({ sistersBenefits })}
        />
      </div>
      {(benefits || limited) && (
        <RowGroup>
          <fieldset className={styles.choice} disabled={!view || saving}>
            <legend className={styles.srOnly}>{t("Ko ti može pisati")}</legend>
            {policyOptions.map((option) => (
              <label key={option.value} className={rowStyles.row} data-two="">
                <input
                  type="radio"
                  name="ko-moze-pisati"
                  checked={view?.policy === option.value}
                  onChange={() => {
                    if (view && view.policy !== option.value) void save({ policy: option.value });
                  }}
                />
                <span className={`${styles.radio} ${styles.radioEnd}`} aria-hidden="true" />
                <span className={rowStyles.text}>
                  <span className={rowStyles.title}>{t(option.title)}</span>
                  <span className={rowStyles.sub}>{t(option.sub)}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </RowGroup>
      )}
      {(error || choiceError) && (
        <p role="alert" className={styles.error}>
          {error ? t(error) : t("Promjena nije potvrđena. Pokušaj kasnije.")}
        </p>
      )}
      <p role="status" className={notice ? styles.note : styles.srOnly}>
        {notice && t(notice)}
      </p>
      {view && limited && view.requests.length > 0 && (
        <>
          <section className={rowStyles.group}>
            <h2>{t("Zahtjevi · {count}", { count: view.requestCount })}</h2>
            <ul className={`${rowStyles.card} ${styles.people}`} data-stagger="">
              {view.requests.map((person) => (
                <PersonRow
                  key={person.id}
                  name={person.name}
                  sub={recentDay(person.since, today, locale, { heading: true })}
                >
                  <button
                    type="button"
                    className={styles.outline}
                    disabled={saving}
                    aria-label={t("Odbij {name}", { name: person.name })}
                    onClick={() => act(person.id, "decline")}
                  >
                    {t("Odbij")}
                  </button>
                  <button
                    type="button"
                    className={styles.fill}
                    disabled={saving}
                    aria-label={t("Dopusti {name}", { name: person.name })}
                    onClick={() => act(person.id, "allow")}
                  >
                    {t("Dopusti")}
                  </button>
                </PersonRow>
              ))}
            </ul>
          </section>
          <p className={styles.note}>
            {t("Zahtjev ne šalje obavijest. Odbijena osoba može pitati ponovo kasnije.")}
          </p>
        </>
      )}
      {view && limited && (
        <>
          <section className={rowStyles.group}>
            <h2>{t("Dopuštene osobe · {count}", { count: view.allowedCount })}</h2>
            {view.allowed.length > 0 ? (
              <ul className={`${rowStyles.card} ${styles.people}`} data-stagger="">
                {view.allowed.map((person) => (
                  <PersonRow
                    key={person.id}
                    name={person.name}
                    sub={t("Dopuštena {date}", { date: localDate(person.since, locale) })}
                  >
                    <button
                      type="button"
                      className={styles.textAction}
                      disabled={saving}
                      aria-label={t("Ukloni {name}", { name: person.name })}
                      onClick={() => act(person.id, "remove")}
                    >
                      {t("Ukloni")}
                    </button>
                  </PersonRow>
                ))}
              </ul>
            ) : (
              <p className={`${rowStyles.card} ${styles.empty}`}>{t("Nema dopuštenih osoba.")}</p>
            )}
          </section>
          <p className={styles.note}>
            {t("Vrijedi za lične poruke. Poruke tvojoj djelatnosti stižu odvojeno.")}
          </p>
        </>
      )}
      {view && limited && view.friends.length > 0 && (
        <section className={rowStyles.group}>
          <h2>{t("Dodaj iz prijatelja")}</h2>
          <ul className={`${rowStyles.card} ${styles.people}`} data-stagger="">
            {view.friends.map((person) => (
              <PersonRow key={person.id} name={person.name} sub={t("Sa liste prijatelja")}>
                <button
                  type="button"
                  className={styles.outline}
                  disabled={saving}
                  aria-label={t("Dodaj {name}", { name: person.name })}
                  onClick={() => act(person.id, "add")}
                >
                  {t("Dodaj")}
                </button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}
      {limited && (
        <p className={styles.soft}>
          {t("Kome prva napišeš, dodaje se među dopuštene. Uklanjaš je jednim dodirom.")}
        </p>
      )}
      <RowGroup>
        <Row
          icon="block"
          title={t("Blokirani korisnici")}
          sub={t("Blokiraš jednim dodirom iz razgovora.")}
          value={view ? String(view.blockedCount) : undefined}
          href={blockedPeoplePath}
        />
      </RowGroup>
    </>
  );
}

/** "Obavijesti" as drawn: this device, then each kind on the phone and by email. */
export function NotificationChoicesScreen({ accountId }: { accountId: string }) {
  const t = useT();
  const { choices, busy, error, change } = useChoices(accountId);
  const rows: {
    title: string;
    sub: string;
    phone: (typeof accountChoiceKeys)[number] | null;
    email: "always" | (typeof accountChoiceKeys)[number] | null;
  }[] = [
    // The mail goes only while the message stays unread, once per unread streak (0077).
    { title: t("Poruke"), sub: t("Nova poruka"), phone: "pushMessages", email: "emailMessages" },
    {
      title: t("Termini i rezervacije"),
      sub: t("Zahtjevi, potvrde, otkazivanja"),
      phone: "pushBookings",
      // Sent to the other party of each request, decision and cancellation; no choice yet.
      email: "always",
    },
    { title: t("Reels"), sub: t("Objava ili odbijanje reela"), phone: "pushReels", email: null },
    {
      title: t("Prijatelji"),
      sub: t("Novi zahtjev, prihvaćen zahtjev"),
      phone: "pushConnections",
      email: null,
    },
    {
      title: t("Novi na AhiBizzu"),
      sub: t("Petkom, kad ima novih u tvom gradu"),
      phone: "pushNews",
      email: null,
    },
    { title: t("Akcije"), sub: t("Nove akcije u tvom gradu"), phone: "pushOffers", email: null },
    {
      title: t("Tražiš li…"),
      sub: t("Usluge u blizini, najviše 2 mjesečno"),
      phone: "pushServices",
      email: null,
    },
    {
      title: t("Sačuvane djelatnosti"),
      sub: t("Nova akcija ili reel"),
      phone: "pushSaved",
      email: null,
    },
    {
      title: t("Tvoja sedmica"),
      sub: t("Ponedjeljkom, za vlasnike djelatnosti"),
      phone: "pushWeek",
      email: null,
    },
    {
      title: t("Recenzije"),
      sub: t("Nova recenzija tvoje djelatnosti"),
      phone: null,
      email: "emailReviews",
    },
    {
      title: t("Djelatnosti i verifikacija"),
      sub: t("Pregled, objava, vraćanje na doradu, oznaka"),
      phone: null,
      email: "always",
    },
    {
      title: t("Nalog i sigurnost"),
      sub: t("Odobrenje naloga, lozinka, prijava s novog uređaja"),
      phone: null,
      email: "always",
    },
  ];
  return (
    <>
      <section className={styles.device} aria-label={t("Obavijesti na ovom uređaju")}>
        <DevicePush actor={accountId} />
      </section>
      <div className={styles.table}>
        <div className={styles.heads} aria-hidden="true">
          <span>{t("Telefon")}</span>
          <span>{t("Email")}</span>
        </div>
        <div className={rowStyles.card}>
          {rows.map((row) => (
            <div key={row.title} className={`${rowStyles.row} ${styles.kind}`} data-two="">
              <span className={rowStyles.text}>
                <span className={rowStyles.title}>{row.title}</span>
                <span className={rowStyles.sub}>{row.sub}</span>
              </span>
              <span className={styles.cell}>
                {row.phone ? (
                  <Switch
                    checked={choices?.[row.phone] ?? true}
                    disabled={!choices || busy}
                    label={`${row.title} · ${t("Telefon")}`}
                    onChange={(next) => {
                      const key = row.phone as keyof AccountChoices;
                      void change({ [key]: next });
                    }}
                  />
                ) : (
                  <span className={styles.none} title={t("Ne šalje se na telefon")}>
                    —
                  </span>
                )}
              </span>
              <span className={styles.cell}>
                {row.email === "always" ? (
                  <Switch
                    checked
                    disabled
                    locked
                    label={`${row.title} · ${t("Email")}`}
                    onChange={() => {}}
                  />
                ) : row.email ? (
                  <Switch
                    checked={choices?.[row.email] ?? true}
                    disabled={!choices || busy}
                    label={`${row.title} · ${t("Email")}`}
                    onChange={(next) => {
                      const key = row.email as keyof AccountChoices;
                      void change({ [key]: next });
                    }}
                  />
                ) : (
                  <span className={styles.none} title={t("Ne šalje se emailom")}>
                    —
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {t("Promjena nije potvrđena. Pokušaj kasnije.")}
        </p>
      )}
      <p className={styles.note}>
        {t("Emailovi o nalogu, djelatnostima, plaćanju i terminima stižu uvijek.")}
      </p>
      <p className={styles.note}>
        {t(
          "Akcije i prijedlozi: najviše jedan dnevno i tri sedmično. Nikad između 21 i 9 sati, ni petkom od 11 do 14.",
        )}
      </p>
    </>
  );
}

/** Saves the archive as one file; when that fails, the sentence that says so. */
async function downloadArchive(address: string): Promise<string | null> {
  try {
    const response = await fetch(address, { cache: "no-store" });
    if (response.status === 429) return msg("Previše arhiva u jednom satu. Pokušaj malo kasnije.");
    if (!response.ok) throw new Error("export_refused");
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `ahibizz-podaci-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    return null;
  } catch {
    return msg("Arhivu trenutno nije moguće pripremiti. Pokušaj ponovo.");
  }
}

/** "Preuzmi svoje podatke" as drawn: choose the parts, then download one file. */
export function DataExportScreen() {
  const t = useT();
  const [chosen, setChosen] = useState<Set<string>>(
      () => new Set(exportParts.filter((part) => part.preset).map((part) => part.query)),
    ),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<string | null>(null);
  const query = exportParts
    .filter((part) => chosen.has(part.query))
    .map((part) => part.query)
    .join(",");
  return (
    <>
      <p className={rowStyles.lead}>
        {t(
          "Pripremamo arhivu sa svim što je tvoje na AhiBizzu. Preuzima se odmah, kao jedan fajl.",
        )}
      </p>
      <RowGroup>
        {exportParts.map((part) => (
          <label key={part.query} className={rowStyles.row}>
            <input
              type="checkbox"
              className={styles.check}
              checked={chosen.has(part.query)}
              onChange={(event) => {
                const next = new Set(chosen);
                if (event.target.checked) next.add(part.query);
                else next.delete(part.query);
                setChosen(next);
              }}
            />
            <span className={rowStyles.text}>
              <span className={rowStyles.title}>{t(part.label)}</span>
            </span>
          </label>
        ))}
      </RowGroup>
      <div className={styles.actions}>
        {query ? (
          <a
            className={styles.primary}
            href={`/api/account/export?dijelovi=${encodeURIComponent(query)}`}
            download
            aria-disabled={busy}
            onClick={async (event) => {
              // A refused download says nothing by itself, so the file is asked for from here.
              event.preventDefault();
              if (busy) return;
              setBusy(true);
              setProblem(null);
              setProblem(await downloadArchive(event.currentTarget.href));
              setBusy(false);
            }}
          >
            <Icon name="download" />
            {t("Pripremi arhivu")}
          </a>
        ) : (
          <span className={styles.primary} aria-disabled="true">
            <Icon name="download" />
            {t("Pripremi arhivu")}
          </span>
        )}
      </div>
      {problem && (
        <p role="alert" className={styles.error}>
          {t(problem)}
        </p>
      )}
    </>
  );
}
