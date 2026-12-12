"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import type { PersonalProfile } from "../../lib/people";
import {
  ProfileRequestError,
  peopleAccountRequest,
  peopleRequest,
  profileError,
  readPersonalProfile,
} from "../../lib/people-client";
import {
  type CompletionDraft,
  type CompletionPart,
  completionChanged,
  completionDraft,
  completionFields,
  completionParts,
  profileLimits,
  skillProblem,
} from "../../lib/profile-completion";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import rows from "../people/details.module.css";
import flow from "../ui/flow-screen.module.css";
import { SuccessMark } from "../ui/SuccessMark";
import form from "./form.module.css";
import styles from "./profile-completion.module.css";

/** The three questions, then the review. */
type Step = 0 | 1 | 2 | 3;
const steps = 4;
const skillProblems = {
  long: msg("Naziv vještine može imati najviše 40 znakova."),
  duplicate: msg("Ta vještina je već dodana."),
  full: msg("Možeš dodati najviše 15 vještina."),
} as const;

/**
 * "Dopuni profil" (the fifth version, a flow on its own screen): "O meni", the city and the
 * skills, one question a step, then a review and one save. It writes the same profile as the
 * rows of "Lični podaci", by the same request and the same limits; every step may be skipped
 * and the rows stay the way to change anything later.
 */
export function ProfileCompletion({ accountId }: { accountId: string }) {
  const t = useT();
  const [profile, setProfile] = useState<PersonalProfile | null>(null);
  const [draft, setDraft] = useState<CompletionDraft>({ bio: "", city: "", skills: [] });
  const [skillInput, setSkillInput] = useState("");
  const [step, setStep] = useState<Step>(0);
  const [unread, setUnread] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  /** Reads the saved profile; `keep` leaves what the person has typed here as it is. */
  const load = useCallback(
    async (keep = false) => {
      setUnread("");
      try {
        const data = await peopleAccountRequest(peopleRequest, accountId, "me");
        const next = readPersonalProfile(data.profile);
        if (next.id !== accountId) throw new ProfileRequestError(401, "ACCOUNT_IDENTITY_CHANGED");
        if (!live.current) return;
        setProfile(next);
        if (!keep) setDraft(completionDraft(next));
      } catch (failure) {
        if (!live.current) return;
        const code = failure instanceof ProfileRequestError ? failure.code : "";
        setUnread(
          ["AUTHENTICATION_REQUIRED", "ACCOUNT_IDENTITY_CHANGED"].includes(code)
            ? profileError(failure)
            : msg("Profil trenutno nije dostupan."),
        );
      }
    },
    [accountId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  // Each step starts at its heading, so a keyboard and a screen reader begin where the eye does.
  function go(next: Step) {
    setError("");
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  /** Adds what stands in the skill field; false when it cannot be added and the person must see why. */
  function addSkill(): boolean {
    const skill = skillInput.trim();
    if (!skill) return true;
    const problem = skillProblem(draft.skills, skill);
    if (problem === "duplicate") {
      setSkillInput("");
      setError(skillProblems.duplicate);
      return false;
    }
    if (problem) {
      setError(skillProblems[problem]);
      return false;
    }
    setDraft({ ...draft, skills: [...draft.skills, skill] });
    setSkillInput("");
    setError("");
    return true;
  }
  function forward() {
    // A skill typed but not yet added goes in with "Dalje", as it does when the rows are saved.
    if (step === 2 && !addSkill()) return;
    go((step + 1) as Step);
  }
  async function save() {
    if (!profile || busy) return;
    if (!completionChanged(profile, draft)) {
      // Nothing was changed: the profile stands as it is saved, and nothing is written.
      setSaved(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await peopleAccountRequest(peopleRequest, accountId, "me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...completionFields(profile, draft),
          expectedVersion: profile.version,
        }),
      });
      const next = readPersonalProfile(result.profile);
      if (next.id !== profile.id || next.version !== profile.version + 1)
        throw new Error("unconfirmed_profile_write");
      if (!live.current) return;
      setProfile(next);
      setSaved(true);
    } catch (failure) {
      if (!live.current) return;
      if (failure instanceof ProfileRequestError && failure.code === "VERSION_CONFLICT") {
        // Changed elsewhere meanwhile: the saved profile is read again, the answers here stay.
        await load(true);
        setError(
          msg(
            "Profil je u međuvremenu izmijenjen na drugom mjestu. Provjeri pregled i sačuvaj ponovo.",
          ),
        );
      } else
        setError(
          failure instanceof ProfileRequestError
            ? profileError(failure)
            : msg("Promjene nisu sačuvane. Tvoj unos je ostao u obrascu."),
        );
    } finally {
      if (live.current) setBusy(false);
    }
  }

  const labels: Record<CompletionPart, string> = {
    bio: t("O meni"),
    city: t("Grad"),
    skills: t("Vještine"),
  };
  const shown: Record<CompletionPart, string> = {
    bio: draft.bio.trim(),
    city: draft.city.trim(),
    skills: draft.skills.join(", "),
  };
  const empty =
    step === 0
      ? !draft.bio.trim()
      : step === 1
        ? !draft.city.trim()
        : draft.skills.length === 0 && !skillInput.trim();
  const bioLength = Array.from(draft.bio.trim()).length;
  return (
    <main
      id="glavni-sadrzaj"
      className={flow.screen}
      data-design="profile-completion"
      data-hides-tab-bar=""
    >
      <div className={flow.top}>
        <Link href="/nalog" className="ui-round" aria-label={t("Zatvori")} prefetch={false}>
          <Icon name="close" />
        </Link>
      </div>
      {profile && !saved && (
        <div
          className={flow.steps}
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={steps}
          aria-valuenow={step + 1}
          aria-label={t("Korak {n} od {m}", { n: step + 1, m: steps })}
        >
          {[0, 1, 2, 3].map((index) => (
            <span key={index} data-on={index <= step ? "" : undefined} />
          ))}
        </div>
      )}
      {saved ? (
        <SuccessMark title={t("Profil je sačuvan.")} focusTitle status className={flow.done}>
          {t("Sve možeš kasnije mijenjati u Ličnim podacima.")}
        </SuccessMark>
      ) : !profile ? (
        unread ? (
          <div className={styles.unread} role="alert">
            <p>{t(unread)}</p>
            <button type="button" className="button button-soft" onClick={() => void load()}>
              {t("Pokušaj ponovo")}
            </button>
          </div>
        ) : (
          <p className={styles.loading} role="status">
            {t("Otvaram profil…")}
          </p>
        )
      ) : (
        <form
          className={styles.step}
          onSubmit={(event) => {
            // Enter in a field moves on; nothing is sent before the review.
            event.preventDefault();
            if (step < 3) forward();
          }}
        >
          <p className={flow.kicker}>{t("Dopuni profil")}</p>
          <h1 ref={heading} tabIndex={-1} className={flow.title}>
            {step === 3 ? t("Pregled") : labels[completionParts[step] ?? "bio"]}
          </h1>
          {step === 0 && (
            <>
              <p className={styles.lead}>{t("Napiši ukratko ko si i čime se baviš.")}</p>
              <label className={`${form.frame} ${styles.field}`}>
                <span className={form.name}>{labels.bio}</span>
                <textarea
                  name="bio"
                  rows={6}
                  maxLength={profileLimits.bio}
                  value={draft.bio}
                  aria-describedby="completion-bio-help"
                  onChange={(event) => setDraft({ ...draft, bio: event.target.value })}
                  dir="auto"
                />
              </label>
              <p className={`${form.help} ${styles.help}`} id="completion-bio-help">
                <span>{t("Do 1.200 znakova")}</span>
                <span dir="ltr">
                  {bioLength} / {profileLimits.bio}
                </span>
              </p>
            </>
          )}
          {step === 1 && (
            <>
              <p className={styles.lead}>{t("U kojem gradu živiš ili radiš?")}</p>
              <label className={`${form.frame} ${styles.field}`}>
                <span className={form.name}>{labels.city}</span>
                <input
                  name="city"
                  autoComplete="address-level2"
                  maxLength={profileLimits.city}
                  value={draft.city}
                  onChange={(event) => setDraft({ ...draft, city: event.target.value })}
                  dir="auto"
                />
              </label>
            </>
          )}
          {step === 2 && (
            <>
              <p className={styles.lead}>{t("Dodaj ono što znaš raditi, jednu po jednu.")}</p>
              <div className={`${rows.skills} ${styles.field}`}>
                {draft.skills.length > 0 && (
                  <ul className={rows.chips}>
                    {draft.skills.map((skill) => (
                      <li key={skill}>
                        <span dir="auto">{skill}</span>
                        <button
                          type="button"
                          aria-label={`${t("Ukloni")} ${skill}`}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              skills: draft.skills.filter((item) => item !== skill),
                            })
                          }
                        >
                          <Icon name="close" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {draft.skills.length < profileLimits.skills && (
                  <div className={rows.skillAdd}>
                    <label className={form.frame}>
                      <span className={form.name}>{t("Dodaj vještinu")}</span>
                      <input
                        value={skillInput}
                        maxLength={profileLimits.skill}
                        aria-describedby="completion-skills-help"
                        onChange={(event) => setSkillInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            addSkill();
                          }
                        }}
                        dir="auto"
                      />
                    </label>
                    <button
                      className="button button-soft"
                      type="button"
                      disabled={!skillInput.trim()}
                      onClick={addSkill}
                    >
                      {t("Dodaj")}
                    </button>
                  </div>
                )}
              </div>
              <p className={form.help} id="completion-skills-help">
                {t("Najviše 15 vještina, svaka do 40 znakova.")}
              </p>
            </>
          )}
          {step === 3 && (
            <>
              <p className={styles.lead}>{t("Provjeri prije čuvanja.")}</p>
              <dl className={styles.review}>
                {completionParts.map((part, index) => (
                  <div key={part}>
                    <dt>{labels[part]}</dt>
                    <dd data-empty={shown[part] ? undefined : ""} dir="auto">
                      {shown[part] || t("Nije upisano")}
                    </dd>
                    <button
                      type="button"
                      className={styles.change}
                      disabled={busy}
                      aria-label={`${t("Izmijeni")}: ${labels[part]}`}
                      onClick={() => go(index as Step)}
                    >
                      {t("Izmijeni")}
                    </button>
                  </div>
                ))}
              </dl>
              <p className={flow.note}>
                <Icon name="eye" aria-hidden="true" />
                <span>
                  {t("Ovo se vidi na tvom profilu. Drugi ga vide samo ako je profil javan.")}
                </span>
              </p>
            </>
          )}
          {error && (
            <p className={flow.error} role="alert">
              {t(error)}
            </p>
          )}
        </form>
      )}
      <div className={flow.foot}>
        {saved ? (
          <Link href="/nalog" className={`button button-ink ${flow.full}`} prefetch={false}>
            {t("U redu")}
          </Link>
        ) : profile ? (
          <>
            {step > 0 && (
              <button
                key="back"
                type="button"
                className="button-link"
                disabled={busy}
                onClick={() => go((step - 1) as Step)}
              >
                {t("Nazad")}
              </button>
            )}
            {step < 3 ? (
              <button
                key="next"
                type="button"
                className={`button button-ink ${flow.end}`}
                onClick={forward}
              >
                {empty ? t("Preskoči") : t("Dalje")}
              </button>
            ) : (
              <button
                key="save"
                type="button"
                className={`button button-ink ${flow.end}`}
                disabled={busy}
                onClick={() => void save()}
              >
                {busy ? t("Čuvanje…") : t("Sačuvaj profil")}
              </button>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
