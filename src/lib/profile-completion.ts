import type { PersonalProfile, PersonalProfileFields } from "./people";

/** "Dopuni profil": a short guided way to fill "O meni", the city and the skills. */
export const profileCompletionPath = "/nalog/dopuna-profila";

/** The limits the profile already has (server/people/validation.ts). */
export const profileLimits = { bio: 1200, city: 100, skill: 40, skills: 15 } as const;

export type CompletionPart = "bio" | "city" | "skills";
export const completionParts: readonly CompletionPart[] = ["bio", "city", "skills"];
export type CompletionDraft = { bio: string; city: string; skills: string[] };

/** What the guided flow would still add; empty when the three parts are filled. */
export function missingProfileParts(
  profile: Pick<PersonalProfileFields, "bio" | "city" | "skills">,
): CompletionPart[] {
  return completionParts.filter((part) =>
    part === "skills" ? profile.skills.length === 0 : !profile[part]?.trim(),
  );
}

export function completionDraft(
  profile: Pick<PersonalProfileFields, "bio" | "city" | "skills">,
): CompletionDraft {
  return { bio: profile.bio ?? "", city: profile.city ?? "", skills: [...profile.skills] };
}

const skillKey = (value: string) => value.normalize("NFKC").toLowerCase();

/** Why a skill cannot be added, by the same rules as the row editor; null when it can. */
export function skillProblem(
  skills: string[],
  input: string,
): "long" | "duplicate" | "full" | null {
  const skill = input.trim();
  if (skill.length > profileLimits.skill) return "long";
  if (skills.some((item) => skillKey(item) === skillKey(skill))) return "duplicate";
  if (skills.length >= profileLimits.skills) return "full";
  return null;
}

/**
 * The whole profile as the flow saves it: only "O meni", the city and the skills come from the
 * draft; the name, the country, the date of birth and the status stay exactly as they are saved.
 */
export function completionFields(
  profile: PersonalProfile,
  draft: CompletionDraft,
): PersonalProfileFields {
  return {
    name: profile.name,
    birthDate: profile.birthDate,
    city: draft.city.trim() || null,
    countryCode: profile.countryCode,
    bio: draft.bio.trim() || null,
    skills: draft.skills.map((skill) => skill.trim()).filter(Boolean),
    workStatus: profile.workStatus,
  };
}

/** Whether the draft differs from what is saved, so an untouched flow writes nothing. */
export function completionChanged(profile: PersonalProfile, draft: CompletionDraft) {
  const next = completionFields(profile, draft);
  return (
    next.bio !== profile.bio ||
    next.city !== profile.city ||
    JSON.stringify(next.skills) !== JSON.stringify(profile.skills)
  );
}
