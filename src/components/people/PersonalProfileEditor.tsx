"use client";

import Image from "next/image";
import {
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { localDate } from "../../lib/display-date";
import {
  countryLabel,
  type PersonalProfile,
  type PersonalProfileFields,
  profileCountries,
  profileImageUrl,
  type WorkStatus,
  workStatusLabels,
} from "../../lib/people";
import form from "../account/form.module.css";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import rows from "./details.module.css";
import { personalProfileImage } from "./PersonalProfileCard";

type Props = {
  profile: PersonalProfile;
  busy: boolean;
  onSave: (fields: PersonalProfileFields) => Promise<void> | void;
  onCancel: () => void;
  onUploadPhoto?: (file: File) => Promise<void>;
  onUploadCover?: (file: File) => Promise<void>;
  onRemovePhoto?: () => Promise<void> | void;
  onRemoveCover?: () => Promise<void> | void;
  photoUrl?: string | null;
  coverUrl?: string | null;
  /** Shown under the rows: the public profile switch. */
  children?: ReactNode;
};
type Operation = "save" | "photo" | "cover" | "remove-photo" | "remove-cover";
const skillKey = (value: string) => value.normalize("NFKC").toLowerCase();

export function PersonalProfileEditor(props: Props) {
  return <ProfileEditor key={props.profile.id} {...props} />;
}

function ProfileEditor({
  profile,
  busy,
  onSave,
  onUploadPhoto,
  onUploadCover,
  onRemovePhoto,
  onRemoveCover,
  photoUrl,
  coverUrl,
  children,
}: Props) {
  const { t, locale } = useI18n();
  const prefix = useId();
  const [fields, setFields] = useState<PersonalProfileFields>(() => ({
    name: profile.name,
    birthDate: profile.birthDate,
    city: profile.city,
    countryCode: profile.countryCode,
    bio: profile.bio,
    skills: [...profile.skills],
    workStatus: profile.workStatus,
  }));
  const [skillInput, setSkillInput] = useState("");
  // The one row open for editing (prototype "licni": a row turns into its field in place).
  const [openKey, setOpenKey] = useState<
    "name" | "bio" | "city" | "countryCode" | "workStatus" | "skills" | "birthDate" | null
  >(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [working, setWorking] = useState<Operation | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const live = useRef(false);
  const pending = useRef(false);
  const objectUrls = useRef<{ photo: string | null; cover: string | null }>({
    photo: null,
    cover: null,
  });
  const locked = busy || working !== null;
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (objectUrls.current.photo) URL.revokeObjectURL(objectUrls.current.photo);
      if (objectUrls.current.cover) URL.revokeObjectURL(objectUrls.current.cover);
      objectUrls.current = { photo: null, cover: null };
    };
  }, []);
  const photo = personalProfileImage(
    photoPreview ?? (photoUrl === undefined ? profileImageUrl(profile, "photo") : photoUrl),
  );
  const cover = profile.canCustomizeCover
    ? personalProfileImage(
        coverPreview ?? (coverUrl === undefined ? profileImageUrl(profile, "cover") : coverUrl),
      )
    : null;
  const countryKnown = profileCountries.some(([code]) => code === fields.countryCode);

  function addSkill() {
    if (locked) return;
    const skill = skillInput.trim();
    if (!skill) return;
    if (skill.length > 40) {
      setError(t("Naziv vještine može imati najviše 40 znakova."));
      return;
    }
    if (fields.skills.some((item) => skillKey(item) === skillKey(skill))) {
      setError(t("Ta vještina je već dodana."));
      return;
    }
    if (fields.skills.length >= 15) {
      setError(t("Možeš dodati najviše 15 vještina."));
      return;
    }
    setFields({ ...fields, skills: [...fields.skills, skill] });
    setSkillInput("");
    setError("");
  }
  async function save(event: FormEvent<HTMLFormElement>): Promise<boolean> {
    event.preventDefault();
    if (busy || pending.current) return false;
    const skills = [...fields.skills];
    const pendingSkill = skillInput.trim();
    if (pendingSkill && !skills.some((item) => skillKey(item) === skillKey(pendingSkill)))
      skills.push(pendingSkill);
    if (
      !fields.name.trim() ||
      fields.name.trim().length > 100 ||
      (fields.city?.trim().length ?? 0) > 100 ||
      (fields.bio?.trim().length ?? 0) > 1200 ||
      skills.length > 15 ||
      skills.some((item) => !item.trim() || item.length > 40)
    ) {
      setError(t("Provjeri ime, opis i vještine prije spremanja."));
      return false;
    }
    const value: PersonalProfileFields = {
      name: fields.name.trim(),
      birthDate: fields.birthDate || null,
      city: fields.city?.trim() || null,
      countryCode: fields.countryCode || null,
      bio: fields.bio?.trim() || null,
      skills,
      workStatus: fields.workStatus,
    };
    pending.current = true;
    setWorking("save");
    setError("");
    setStatus("");
    setFields(value);
    setSkillInput("");
    try {
      // The workspace says "Profil je sačuvan." above the rows.
      await onSave(value);
      return true;
    } catch {
      if (live.current) setError(t("Promjene nisu sačuvane. Tvoj unos je ostao u obrascu."));
      return false;
    } finally {
      pending.current = false;
      if (live.current) setWorking(null);
    }
  }
  async function upload(event: ChangeEvent<HTMLInputElement>, kind: "photo" | "cover") {
    const file = event.target.files?.[0];
    event.target.value = "";
    const callback =
      kind === "photo" ? onUploadPhoto : profile.canCustomizeCover ? onUploadCover : undefined;
    if (!file || !callback || busy || pending.current) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size === 0) {
      setError(t("Izaberi JPG, PNG ili WEBP fotografiju."));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError(t("Fotografija može imati najviše 4 MB."));
      return;
    }
    pending.current = true;
    setWorking(kind);
    setError("");
    setStatus("");
    const setPreview = kind === "photo" ? setPhotoPreview : setCoverPreview;
    try {
      const url = URL.createObjectURL(file);
      if (objectUrls.current[kind]) URL.revokeObjectURL(objectUrls.current[kind]);
      objectUrls.current[kind] = url;
      setPreview(url);
      await callback(file);
      if (live.current)
        setStatus(
          kind === "photo" ? t("Profilna fotografija je sačuvana.") : t("Naslovnica je sačuvana."),
        );
    } catch {
      if (live.current) setError(t("Fotografija nije sačuvana. Pokušaj ponovo."));
    } finally {
      pending.current = false;
      if (objectUrls.current[kind]) URL.revokeObjectURL(objectUrls.current[kind]);
      objectUrls.current[kind] = null;
      if (live.current) {
        setPreview(null);
        setWorking(null);
      }
    }
  }
  async function remove(kind: "photo" | "cover") {
    const callback =
      kind === "photo" ? onRemovePhoto : profile.canCustomizeCover ? onRemoveCover : undefined;
    if (!callback || busy || pending.current) return;
    pending.current = true;
    setWorking(kind === "photo" ? "remove-photo" : "remove-cover");
    setError("");
    setStatus("");
    try {
      await callback();
      if (live.current)
        setStatus(
          kind === "photo"
            ? t("Profilna fotografija je uklonjena.")
            : t("Vraćena je AhiBizz naslovnica."),
        );
    } catch {
      if (live.current) setError(t("Fotografija nije uklonjena. Pokušaj ponovo."));
    } finally {
      pending.current = false;
      if (live.current) setWorking(null);
    }
  }
  type Key = "name" | "bio" | "city" | "countryCode" | "workStatus" | "skills" | "birthDate";
  const saved: PersonalProfileFields = {
    name: profile.name,
    birthDate: profile.birthDate,
    city: profile.city,
    countryCode: profile.countryCode,
    bio: profile.bio,
    skills: profile.skills,
    workStatus: profile.workStatus,
  };
  const labels: Record<Key, string> = {
    name: t("Ime i prezime"),
    bio: t("O meni"),
    city: t("Grad"),
    countryCode: t("Država"),
    workStatus: t("Trenutni status"),
    skills: t("Vještine"),
    birthDate: t("Datum rođenja"),
  };
  const shown: Record<Key, string | null> = {
    name: saved.name || null,
    bio: saved.bio,
    city: saved.city,
    countryCode: saved.countryCode ? countryLabel(saved.countryCode, locale) : null,
    workStatus: saved.workStatus === "not_specified" ? null : t(workStatusLabels[saved.workStatus]),
    skills: saved.skills.length ? saved.skills.join(", ") : null,
    birthDate: saved.birthDate ? localDate(`${saved.birthDate}T12:00:00Z`, locale, "UTC") : null,
  };
  function open(key: Key) {
    setFields({ ...saved, skills: [...saved.skills] });
    setSkillInput("");
    setError("");
    setStatus("");
    setOpenKey(key);
  }
  function close(key: Key) {
    setFields({ ...saved, skills: [...saved.skills] });
    setSkillInput("");
    setError("");
    setOpenKey(null);
    window.requestAnimationFrame(() =>
      document.getElementById(`${prefix}-edit-${key}`)?.focus({ preventScroll: true }),
    );
  }
  const field = (key: Key) => {
    switch (key) {
      case "name":
        return (
          <label className={form.frame}>
            <span className={form.name}>{labels.name}</span>
            <input
              name="name"
              autoComplete="name"
              maxLength={100}
              required
              aria-invalid={error && !fields.name.trim() ? true : undefined}
              value={fields.name}
              onChange={(event) => setFields({ ...fields, name: event.target.value })}
            />
          </label>
        );
      case "bio":
        return (
          <div>
            <label className={form.frame}>
              <span className={form.name}>{labels.bio}</span>
              <textarea
                name="bio"
                maxLength={1200}
                rows={4}
                value={fields.bio ?? ""}
                onChange={(event) => setFields({ ...fields, bio: event.target.value || null })}
              />
            </label>
            <p className={form.help}>{t("Do 1.200 znakova")}</p>
          </div>
        );
      case "city":
        return (
          <label className={form.frame}>
            <span className={form.name}>{labels.city}</span>
            <input
              name="city"
              autoComplete="address-level2"
              maxLength={100}
              value={fields.city ?? ""}
              onChange={(event) => setFields({ ...fields, city: event.target.value || null })}
            />
          </label>
        );
      case "countryCode":
        return (
          <label className={form.frame}>
            <span className={form.name}>{labels.countryCode}</span>
            <select
              name="countryCode"
              autoComplete="country"
              value={fields.countryCode ?? ""}
              onChange={(event) =>
                setFields({ ...fields, countryCode: event.target.value || null })
              }
            >
              <option value="">{t("Nije odabrano")}</option>
              {profileCountries.map(([code]) => (
                <option key={code} value={code}>
                  {countryLabel(code, locale)}
                </option>
              ))}
              {fields.countryCode && !countryKnown && (
                <option value={fields.countryCode}>{fields.countryCode}</option>
              )}
            </select>
          </label>
        );
      case "workStatus":
        return (
          <label className={form.frame}>
            <span className={form.name}>{labels.workStatus}</span>
            <select
              name="workStatus"
              value={fields.workStatus}
              onChange={(event) =>
                setFields({ ...fields, workStatus: event.target.value as WorkStatus })
              }
            >
              {Object.entries(workStatusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
        );
      case "skills":
        return (
          <div className={rows.skills}>
            {fields.skills.length > 0 && (
              <ul className={rows.chips}>
                {fields.skills.map((skill) => (
                  <li key={skill}>
                    <span dir="auto">{skill}</span>
                    <button
                      type="button"
                      aria-label={`${t("Ukloni")} ${skill}`}
                      onClick={() =>
                        setFields({
                          ...fields,
                          skills: fields.skills.filter((item) => item !== skill),
                        })
                      }
                    >
                      <Icon name="close" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {fields.skills.length < 15 && (
              <div className={rows.skillAdd}>
                <label className={form.frame}>
                  <span className={form.name}>{t("Dodaj vještinu")}</span>
                  <input
                    value={skillInput}
                    maxLength={40}
                    onChange={(event) => setSkillInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        addSkill();
                      }
                    }}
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
        );
      case "birthDate":
        return (
          <div>
            <label className={form.frame}>
              <span className={form.name}>{labels.birthDate}</span>
              <input
                name="birthDate"
                type="date"
                autoComplete="bday"
                value={fields.birthDate ?? ""}
                onChange={(event) =>
                  setFields({ ...fields, birthDate: event.target.value || null })
                }
              />
            </label>
            <p className={form.help}>{t("Privatno · ne prikazuje se na profilu")}</p>
          </div>
        );
    }
  };
  const keys: Key[] = ["name", "bio", "city", "countryCode", "workStatus", "skills", "birthDate"];
  return (
    <div className={rows.details} aria-busy={locked}>
      <p className={rows.intro}>{t("Ovo vide ljudi na tvom profilu, osim datuma rođenja.")}</p>
      {error && !openKey && (
        <p className={form.note} data-tone="error" role="alert">
          <Icon name="warning" />
          {error}
        </p>
      )}
      <p className={rows.status} role="status">
        {status}
      </p>
      <div className={rows.list}>
        <div className={rows.row}>
          <span className={rows.text}>
            <span className={rows.title}>{t("Profilna fotografija")}</span>
            <span className={rows.sub}>
              {working === "photo"
                ? t("Spremanje…")
                : photo
                  ? t("JPG, PNG ili WEBP do 4 MB")
                  : t("Sada se prikazuju inicijali")}
            </span>
            {photo && onRemovePhoto && (
              <button
                className={rows.inline}
                type="button"
                disabled={locked}
                onClick={() => void remove("photo")}
              >
                {t("Ukloni fotografiju")}
              </button>
            )}
          </span>
          {photo && (
            <Image
              className={rows.thumb}
              src={photo}
              alt={t("Profilna fotografija")}
              width={88}
              height={88}
              unoptimized
            />
          )}
          {onUploadPhoto && (
            <label className={rows.edit} data-disabled={locked || undefined}>
              {photo ? t("Promijeni") : t("Dodaj")}
              <input
                className={rows.file}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label={t("Odaberi profilnu fotografiju")}
                disabled={locked}
                onChange={(event) => void upload(event, "photo")}
              />
            </label>
          )}
        </div>
        {profile.canCustomizeCover && (onUploadCover || (cover && onRemoveCover)) && (
          <div className={rows.row}>
            <span className={rows.text}>
              <span className={rows.title}>{t("Naslovna fotografija")}</span>
              <span className={rows.sub}>
                {working === "cover"
                  ? t("Spremanje…")
                  : cover
                    ? t("JPG, PNG ili WEBP do 4 MB")
                    : t("AhiBizz naslovnica")}
              </span>
              {cover && onRemoveCover && (
                <button
                  className={rows.inline}
                  type="button"
                  disabled={locked}
                  onClick={() => void remove("cover")}
                >
                  {t("Ukloni")}
                </button>
              )}
            </span>
            {onUploadCover && (
              <label className={rows.edit} data-disabled={locked || undefined}>
                {cover ? t("Promijeni") : t("Dodaj")}
                <input
                  className={rows.file}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label={t("Odaberi naslovnicu")}
                  disabled={locked}
                  onChange={(event) => void upload(event, "cover")}
                />
              </label>
            )}
          </div>
        )}
        {keys.map((key) =>
          openKey === key ? (
            <form
              key={key}
              className={rows.open}
              onSubmit={(event) => {
                void save(event).then((done) => {
                  if (done) close(key);
                });
              }}
              aria-label={labels[key]}
            >
              <fieldset disabled={locked} className={form.fields}>
                {field(key)}
                {error && (
                  <p className={form.note} data-tone="error" role="alert">
                    <Icon name="warning" />
                    {error}
                  </p>
                )}
                <div className={rows.actions}>
                  <button type="button" className={form.quiet} onClick={() => close(key)}>
                    {t("Odustani")}
                  </button>
                  <button type="submit" className="button button-ink button-small">
                    {working === "save" ? t("Spremanje…") : t("Sačuvaj")}
                  </button>
                </div>
              </fieldset>
            </form>
          ) : (
            <div key={key} className={rows.row}>
              <span className={rows.text}>
                <span className={rows.title}>{labels[key]}</span>
                <span className={rows.sub} dir="auto">
                  {shown[key] ?? t("Nije upisano")}
                </span>
                {key === "birthDate" && (
                  <span className={rows.sub}>{t("Privatno · ne prikazuje se na profilu")}</span>
                )}
              </span>
              <button
                id={`${prefix}-edit-${key}`}
                type="button"
                className={rows.edit}
                disabled={locked || openKey !== null}
                aria-label={`${t("Uredi")}: ${labels[key]}`}
                onClick={() => open(key)}
              >
                {shown[key] ? t("Uredi") : t("Dodaj")}
              </button>
            </div>
          ),
        )}
      </div>
      {children}
    </div>
  );
}
