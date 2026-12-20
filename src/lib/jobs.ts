/**
 * Poslovi (docs/PROIZVOD.md 9c): what a job ad and a job profile hold and how the input is
 * checked. Shared by the server and any screen that sends them; migration 0112 checks the same
 * bounds again. Nothing here depends on a membership and nothing grants a mark.
 */
import { msg } from "./i18n/translate";

export const jobWorkTimes = ["full", "part", "weekend", "seasonal"] as const;
export type JobWorkTime = (typeof jobWorkTimes)[number];
export const jobExperiences = ["none", "preferred", "required"] as const;
export type JobExperience = (typeof jobExperiences)[number];
export const jobAvailabilities = [...jobWorkTimes, "now"] as const;
export type JobAvailability = (typeof jobAvailabilities)[number];
export const jobApplicationStatuses = ["waiting", "talking", "declined", "withdrawn"] as const;
export type JobApplicationStatus = (typeof jobApplicationStatuses)[number];
export const jobCandidateTabs = {
  new: "waiting",
  talking: "talking",
  declined: "declined",
} as const;

export const jobLimits = {
  title: [3, 80],
  hoursNote: 40,
  salary: 60,
  description: [10, 2000],
  headline: [2, 80],
  city: [2, 80],
  profileExperience: 60,
  about: 1000,
  /** Days an ad stays public. */
  adDays: 30,
  /** Active ads one business may have; the same for every membership. */
  activeAds: 10,
  /** Applications one account may send in a day. */
  applicationsPerDay: 20,
  pageSize: 20,
} as const;

export const jobWorkTimeLabel: Record<JobWorkTime, string> = {
  full: msg("Puno radno vrijeme"),
  part: msg("Pola radnog vremena"),
  weekend: msg("Vikendom"),
  seasonal: msg("Sezonski"),
};
export const jobExperienceLabel: Record<JobExperience, string> = {
  none: msg("Bez iskustva"),
  preferred: msg("Iskustvo je prednost"),
  required: msg("Potrebno iskustvo"),
};
export const jobApplicationStatusLabel: Record<JobApplicationStatus, string> = {
  waiting: msg("Čeka odgovor"),
  talking: msg("U razgovoru"),
  declined: msg("Nije izabrano"),
  withdrawn: msg("Povučena prijava"),
};

export type JobAdInput = {
  title: string;
  workTime: JobWorkTime;
  hoursNote: string | null;
  experience: JobExperience;
  salary: string | null;
  description: string;
  womenOnly: boolean;
};
export type JobProfileInput = {
  expectedVersion: number;
  visible: boolean;
  headline: string;
  city: string;
  experience: string | null;
  availability: JobAvailability[];
  categoryId: string | null;
  about: string | null;
};

/** `field` names the one bad field, when there is one. */
export class JobInputError extends Error {
  readonly code = "INVALID_REQUEST";
  constructor(readonly field?: string) {
    super("INVALID_REQUEST");
  }
}
const bad = (field?: string): never => {
  throw new JobInputError(field);
};

export const jobUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A plain object with only the allowed keys. */
export function jobObject(input: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) bad();
  const unknown = Object.keys(input as object).find((key) => !allowed.includes(key));
  if (unknown !== undefined) bad(unknown);
  return input as Record<string, unknown>;
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are refused.
const control = /[\u0000-\u001f\u007f-\u009f]/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: every control character but a new line.
const controlButLines = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;
export function boundedText(
  value: unknown,
  field: string,
  min: number,
  max: number,
  lines = false,
): string | null {
  if (value === undefined || value === null) return min ? bad(field) : null;
  if (typeof value !== "string") bad(field);
  const clean = (value as string).replace(/\r\n?/g, "\n").trim();
  if ((lines ? controlButLines : control).test(clean)) bad(field);
  if (!clean && !min) return null;
  if (clean.length < min || clean.length > max) bad(field);
  return clean;
}

/** A version the caller last saw: a whole number, 0 only where a record may be created. */
export function readExpectedVersion(input: unknown, min = 1): number {
  const version = jobObject(input, ["expectedVersion"]).expectedVersion;
  return wholeVersion(version, min);
}
function wholeVersion(value: unknown, min: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min)
    bad("expectedVersion");
  return value as number;
}

export function readJobAdInput(input: unknown): JobAdInput {
  const v = jobObject(input, [
    "title",
    "workTime",
    "hoursNote",
    "experience",
    "salary",
    "description",
    "womenOnly",
  ]);
  if (!jobWorkTimes.includes(v.workTime as JobWorkTime)) bad("workTime");
  if (!jobExperiences.includes(v.experience as JobExperience)) bad("experience");
  if (v.womenOnly !== undefined && typeof v.womenOnly !== "boolean") bad("womenOnly");
  return {
    title: boundedText(v.title, "title", ...jobLimits.title) as string,
    workTime: v.workTime as JobWorkTime,
    hoursNote: boundedText(v.hoursNote, "hoursNote", 0, jobLimits.hoursNote),
    experience: v.experience as JobExperience,
    salary: boundedText(v.salary, "salary", 0, jobLimits.salary),
    description: boundedText(
      v.description,
      "description",
      ...jobLimits.description,
      true,
    ) as string,
    womenOnly: v.womenOnly === true,
  };
}

export function readJobProfileInput(input: unknown): JobProfileInput {
  const v = jobObject(input, [
    "expectedVersion",
    "visible",
    "headline",
    "city",
    "experience",
    "availability",
    "categoryId",
    "about",
  ]);
  if (typeof v.visible !== "boolean") bad("visible");
  const availability = v.availability;
  if (
    !Array.isArray(availability) ||
    availability.length < 1 ||
    new Set(availability).size !== availability.length ||
    availability.some((item) => !jobAvailabilities.includes(item))
  )
    bad("availability");
  if (
    v.categoryId !== undefined &&
    v.categoryId !== null &&
    (typeof v.categoryId !== "string" || !jobUuid.test(v.categoryId))
  )
    bad("categoryId");
  return {
    expectedVersion: wholeVersion(v.expectedVersion, 0),
    visible: v.visible as boolean,
    headline: boundedText(v.headline, "headline", ...jobLimits.headline) as string,
    city: boundedText(v.city, "city", ...jobLimits.city) as string,
    experience: boundedText(v.experience, "experience", 0, jobLimits.profileExperience),
    availability: availability as JobAvailability[],
    categoryId: typeof v.categoryId === "string" ? v.categoryId.toLowerCase() : null,
    about: boundedText(v.about, "about", 0, jobLimits.about, true),
  };
}
