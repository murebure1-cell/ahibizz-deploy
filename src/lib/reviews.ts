import { msg } from "./i18n/translate";
import { investorEmail } from "./investment";

export type ReviewSummary = { count: number; sum: number };
/** How many visible reviews carry each rating: the bars beside the average. */
export type ReviewByRating = Record<"1" | "2" | "3" | "4" | "5", number>;
/** The words a member may tick on his own review (migration 0118); at most five, each once. */
export const reviewTagLabels = {
  tasty: msg("Ukusno"),
  friendly: msg("Ljubazni"),
  clean: msg("Čisto"),
  fast: msg("Brzo"),
  good_price: msg("Dobra cijena"),
} as const;
export type ReviewTag = keyof typeof reviewTagLabels;
export const reviewTags = Object.keys(reviewTagLabels) as ReviewTag[];
/** Known tags, each once, in the order of the list; null for anything else. Used on both sides. */
export function readReviewTags(value: unknown): ReviewTag[] | null {
  if (
    !Array.isArray(value) ||
    value.length > reviewTags.length ||
    new Set(value).size !== value.length ||
    value.some((tag) => !reviewTags.includes(tag))
  )
    return null;
  return reviewTags.filter((tag) => value.includes(tag));
}
/** A photo on a review: `/api/reviews/photos/{reviewId}/{slot}?v={version}`. */
export type ReviewPhoto = { slot: number; version: number; width: number; height: number };
export const reviewPhotoSlots = 3;
export const reviewSorts = ["newest", "best", "worst"] as const;
export type ReviewSort = (typeof reviewSorts)[number];
/**
 * A member with a public profile has an id; a member with a private profile is "Korisnik
 * AhiBizza"; a guest without an account (migration 0072) is shown by the name he wrote and is
 * marked `guest`. A guest's e-mail address is never part of any answer.
 */
export type ReviewAuthor = {
  id: string | null;
  name: string;
  photoVersion: number | null;
  guest?: true;
};
export type PublicReview = {
  id: string;
  rating: number;
  text: string;
  createdAt: string;
  updatedAt: string;
  author: ReviewAuthor;
  /** The day of the visit (YYYY-MM-DD); null for a review written before it was asked. */
  visitDate: string | null;
  /** The administration saw and accepted a receipt or a photo: "Uz dokaz". */
  withProof: boolean;
  tags: ReviewTag[];
  /** Always empty for a guest's review. */
  photos: ReviewPhoto[];
};
/** A review needs some text, of any length (the owner, 2026-12-06; migration 0083). */
export const reviewTextMin = 1;
export const reviewTextMax = 2000;
/** The earliest visit day a review may name. */
export const reviewFirstVisitDay = "2020-01-01";
/** The state of a proof: waiting for the administration, accepted or rejected. */
export type ReviewProofState = "pending" | "accepted" | "rejected";

/** Today's calendar day in Bosnia and Herzegovina, YYYY-MM-DD. */
export function reviewToday(now = Date.now()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sarajevo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(now));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
/** A real calendar day from 2020-01-01 to today in Sarajevo, or null. */
export function readVisitDate(value: unknown, today = reviewToday()): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day ||
    value < reviewFirstVisitDay ||
    value > today
  )
    return null;
  return value;
}
/** The text's length as the database counts it (characters, not UTF-16 units), trimmed. */
export function reviewTextLength(text: string): number {
  return [...text.trim()].length;
}
/** Plain text without control or formatting characters and without angle brackets. */
function plainText(text: string): boolean {
  return !/[\p{Cc}\p{Cf}<>]/u.test(text.replace(/[\n\r\t]/g, ""));
}
/** A guest's name: 3 to 80 characters with at least two words ("Ime i prezime"). */
export function readGuestName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  const length = [...name].length;
  if (length < 3 || length > 80 || !plainText(name) || name.split(" ").length < 2) return null;
  return name;
}
export type GuestReviewInput = {
  name: string;
  email: string;
  rating: number;
  text: string;
  visitDate: string;
};
export type GuestReviewField = "name" | "email" | "rating" | "text" | "visitDate";
/** What a guest's form sent, checked on the server as in the browser. Unknown keys refuse all. */
export function readGuestReview(
  payload: unknown,
  today = reviewToday(),
): { ok: true; value: GuestReviewInput } | { ok: false; fields: GuestReviewField[] } {
  const all: GuestReviewField[] = ["name", "email", "rating", "text", "visitDate"];
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    return { ok: false, fields: all };
  const body = payload as Record<string, unknown>;
  if (Object.keys(body).some((key) => !(all as string[]).includes(key)))
    return { ok: false, fields: all };
  const fields: GuestReviewField[] = [];
  const name = readGuestName(body.name);
  if (!name) fields.push("name");
  const email = investorEmail(body.email);
  if (!email) fields.push("email");
  const rating = body.rating;
  if (!Number.isInteger(rating) || (rating as number) < 1 || (rating as number) > 5)
    fields.push("rating");
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (reviewTextLength(text) < reviewTextMin || text.length > reviewTextMax || !plainText(text))
    fields.push("text");
  const visitDate = readVisitDate(body.visitDate, today);
  if (!visitDate) fields.push("visitDate");
  if (fields.length || !name || !email || !visitDate) return { ok: false, fields };
  return { ok: true, value: { name, email, rating: rating as number, text, visitDate } };
}
export type ReviewPage = {
  items: PublicReview[];
  page: number;
  hasMore: boolean;
  summary: ReviewSummary & { byRating?: ReviewByRating };
};
export type OwnReview = {
  id: string;
  rating: number;
  text: string;
  withdrawn: boolean;
  hidden: boolean;
  version: number;
  visitDate: string | null;
  /** The administration's reason of the latest hiding, while the review is hidden. */
  hiddenReason: string | null;
  proof: ReviewProofState | null;
  tags: ReviewTag[];
  photos: ReviewPhoto[];
};
export type OwnReviewState = { accountId: string; canReview: boolean; review: OwnReview | null };
export type ReviewCommand = { id: string; version: number };
export type ReviewSaveInput = {
  rating: number;
  text: string;
  visitDate: string;
  /** Left out: the stored tags stay. */
  tags?: ReviewTag[];
  expectedVersion: number;
  idempotencyKey: string;
};
export type ReviewVersionInput = { expectedVersion: number; idempotencyKey: string };
export type ReviewModerationItem = PublicReview & {
  businessId: string;
  businessTitle: string;
  version: number;
  hidden: boolean;
  withdrawn: boolean;
  /** A guest's review: whether the guest opened the link; null for a member's review. */
  guest: { confirmed: boolean } | null;
  /** The proof, if one was added: null while the administration has not decided. */
  proof: { decision: "accepted" | "rejected" | null } | null;
  /** What the owner of the business answered. */
  reply: string | null;
};
export type ReviewModerationPage = {
  items: ReviewModerationItem[];
  page: number;
  hasMore: boolean;
  accountId: string;
};
export type ReviewsAdminApi = {
  list(page?: number, accountId?: string, signal?: AbortSignal): Promise<ReviewModerationPage>;
  moderate(
    id: string,
    input: ReviewVersionInput & { hidden: boolean; reason: string },
    accountId: string,
  ): Promise<ReviewCommand>;
  decideProof(id: string, accepted: boolean, accountId: string): Promise<void>;
  deleteGuest(id: string, accountId: string): Promise<void>;
};
/** The proof image of a review, for the administration only. */
export function reviewProofPath(id: string): string {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("invalid_review_id");
  return `/api/reviews/admin/${id}/proof`;
}
export type GuestReviewSent = { sent: true; uploadToken: string | null };
export type ReviewsApi = {
  list(businessId: string, page?: number): Promise<ReviewPage>;
  own(businessId: string): Promise<OwnReviewState>;
  save(businessId: string, input: ReviewSaveInput, accountId: string): Promise<ReviewCommand>;
  withdraw(
    businessId: string,
    input: ReviewVersionInput,
    accountId: string,
  ): Promise<ReviewCommand>;
  /** A guest's review: stored unpublished; the link to publish it goes to the address. */
  guest(businessId: string, input: GuestReviewInput): Promise<GuestReviewSent>;
  /** A receipt or photo: a member names his review, a guest sends the token he was given. */
  proof(file: Blob, owner: { reviewId: string } | { uploadToken: string }): Promise<void>;
  /** Publishes a guest's review from the token in the e-mailed link. */
  confirm(token: string): Promise<{ businessId: string }>;
};
export class ReviewsClientError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
  }
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("invalid_reviews_response");
  return value as Record<string, unknown>;
}
function integer(v: unknown, min: number, max = 2147483647): v is number {
  return Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
}
function id(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
}
function day(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
}
const proofStates: readonly unknown[] = ["pending", "accepted", "rejected"];
export function readReviewSummary(value: unknown): ReviewSummary {
  const v = record(value);
  if (
    !integer(v.count, 0) ||
    !integer(v.sum, 0, Number.MAX_SAFE_INTEGER) ||
    v.sum < v.count ||
    v.sum > 5 * v.count
  )
    throw new Error("invalid_reviews_response");
  return { count: v.count, sum: v.sum };
}
/** The five counts of a list's summary; together they are its count. */
export function readReviewByRating(value: unknown, count: number): ReviewByRating {
  const v = record(value),
    keys = ["1", "2", "3", "4", "5"] as const;
  if (
    keys.some((key) => !integer(v[key], 0)) ||
    keys.reduce((sum, key) => sum + (v[key] as number), 0) !== count
  )
    throw new Error("invalid_reviews_response");
  return { "1": v["1"], "2": v["2"], "3": v["3"], "4": v["4"], "5": v["5"] } as ReviewByRating;
}
/** Tags and photos of a review; both are absent in answers written before migration 0118. */
function readTagsAndPhotos(v: Record<string, unknown>) {
  const tags = readReviewTags(v.tags ?? []),
    photos = v.photos ?? [];
  if (!tags || !Array.isArray(photos) || photos.length > reviewPhotoSlots)
    throw new Error("invalid_reviews_response");
  return {
    tags,
    photos: photos.map((item): ReviewPhoto => {
      const p = record(item);
      if (
        !integer(p.slot, 1, reviewPhotoSlots) ||
        !integer(p.version, 1) ||
        !integer(p.width, 1, 1600) ||
        !integer(p.height, 1, 1200)
      )
        throw new Error("invalid_reviews_response");
      return { slot: p.slot, version: p.version, width: p.width, height: p.height };
    }),
  };
}
/** The answer of a photo upload or removal: the photos the review has now. */
export function readReviewPhotos(value: unknown): { photos: ReviewPhoto[] } {
  return { photos: readTagsAndPhotos({ photos: record(value).photos }).photos };
}

/** Also used by the PostgreSQL review-name projection. */
export const reviewNameEmail = /[^\s@]+@[^\s@.]+\.[^\s@.]+/u;
export const anonymousReviewName = "Korisnik AhiBizza";

/**
 * The name a review carries when its author's profile is not public: the first name and the
 * first letter of the last ("Kenan K."), with no link and no photo. A missing name or one
 * containing an e-mail address becomes "Korisnik AhiBizza". A name the server already
 * shortened passes unchanged; the parser applies it again so a full name never reaches the page.
 */
export function shortReviewName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed === anonymousReviewName || reviewNameEmail.test(trimmed))
    return anonymousReviewName;
  const parts = trimmed.split(/\s+/);
  const first = parts[0];
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  const initial = last ? Array.from(last)[0]?.toLocaleUpperCase("bs") : undefined;
  return initial ? `${first} ${initial}.` : trimmed;
}
export function readPublicReview(value: unknown): PublicReview {
  const v = record(value),
    author = record(v.author);
  if (
    !id(v.id) ||
    !integer(v.rating, 1, 5) ||
    typeof v.text !== "string" ||
    !v.text.trim() ||
    v.text.length > 2000 ||
    typeof v.createdAt !== "string" ||
    !Number.isFinite(Date.parse(v.createdAt)) ||
    typeof v.updatedAt !== "string" ||
    !Number.isFinite(Date.parse(v.updatedAt)) ||
    !(author.id === null || id(author.id)) ||
    typeof author.name !== "string" ||
    !author.name.trim() ||
    author.name.length > 100 ||
    !(author.photoVersion === null || integer(author.photoVersion, 1)) ||
    !(v.visitDate === undefined || v.visitDate === null || day(v.visitDate)) ||
    !(v.withProof === undefined || typeof v.withProof === "boolean")
  )
    throw new Error("invalid_reviews_response");
  return {
    id: v.id,
    rating: v.rating,
    text: v.text,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
    author:
      author.id === null
        ? author.guest === true
          ? { id: null, name: author.name, photoVersion: null, guest: true }
          : { id: null, name: shortReviewName(author.name), photoVersion: null }
        : {
            id: author.id as string,
            name: author.name,
            photoVersion: author.photoVersion as number | null,
          },
    visitDate: typeof v.visitDate === "string" ? v.visitDate : null,
    withProof: v.withProof === true,
    ...readTagsAndPhotos(v),
  };
}
export function readReviewPage(value: unknown): ReviewPage {
  const v = record(value);
  if (
    !Array.isArray(v.items) ||
    v.items.length > 20 ||
    !integer(v.page, 1, 1000) ||
    typeof v.hasMore !== "boolean"
  )
    throw new Error("invalid_reviews_response");
  const summary = readReviewSummary(v.summary),
    byRating = record(v.summary).byRating;
  return {
    items: v.items.map(readPublicReview),
    page: v.page,
    hasMore: v.hasMore,
    summary:
      byRating === undefined
        ? summary
        : { ...summary, byRating: readReviewByRating(byRating, summary.count) },
  };
}
export function readOwnReviewState(value: unknown): OwnReviewState {
  const v = record(value);
  if (!id(v.accountId) || typeof v.canReview !== "boolean")
    throw new Error("invalid_reviews_response");
  if (v.review === null) return { accountId: v.accountId, canReview: v.canReview, review: null };
  const r = record(v.review);
  if (
    !id(r.id) ||
    !integer(r.rating, 1, 5) ||
    typeof r.text !== "string" ||
    !r.text.trim() ||
    r.text.length > 2000 ||
    typeof r.withdrawn !== "boolean" ||
    typeof r.hidden !== "boolean" ||
    !integer(r.version, 1) ||
    !(r.visitDate === undefined || r.visitDate === null || day(r.visitDate)) ||
    !(
      r.hiddenReason === undefined ||
      r.hiddenReason === null ||
      (typeof r.hiddenReason === "string" && r.hiddenReason.length <= 500)
    ) ||
    !(r.proof === undefined || r.proof === null || proofStates.includes(r.proof))
  )
    throw new Error("invalid_reviews_response");
  return {
    accountId: v.accountId,
    canReview: v.canReview,
    review: {
      id: r.id,
      rating: r.rating,
      text: r.text,
      withdrawn: r.withdrawn,
      hidden: r.hidden,
      version: r.version,
      visitDate: typeof r.visitDate === "string" ? r.visitDate : null,
      hiddenReason: r.hidden && typeof r.hiddenReason === "string" ? r.hiddenReason : null,
      proof: (r.proof as ReviewProofState | null | undefined) ?? null,
      ...readTagsAndPhotos(r),
    },
  };
}
export function readReviewCommand(value: unknown): ReviewCommand {
  const v = record(value);
  if (!id(v.id) || !integer(v.version, 1)) throw new Error("invalid_reviews_response");
  return { id: v.id, version: v.version };
}
export function readReviewModerationPage(value: unknown): ReviewModerationPage {
  const v = record(value);
  if (
    !Array.isArray(v.items) ||
    v.items.length > 20 ||
    !integer(v.page, 1, 1000) ||
    typeof v.hasMore !== "boolean" ||
    !id(v.accountId)
  )
    throw new Error("invalid_reviews_response");
  return {
    accountId: v.accountId,
    page: v.page,
    hasMore: v.hasMore,
    items: v.items.map((item) => {
      const r = record(item);
      if (
        !id(r.businessId) ||
        typeof r.businessTitle !== "string" ||
        !r.businessTitle.trim() ||
        r.businessTitle.length > 120 ||
        !integer(r.version, 1) ||
        typeof r.hidden !== "boolean" ||
        typeof r.withdrawn !== "boolean"
      )
        throw new Error("invalid_reviews_response");
      const guest = r.guest === null || r.guest === undefined ? null : record(r.guest);
      const proof = r.proof === null || r.proof === undefined ? null : record(r.proof);
      if (
        (guest && typeof guest.confirmed !== "boolean") ||
        (proof &&
          !(proof.decision === null || ["accepted", "rejected"].includes(String(proof.decision))))
      )
        throw new Error("invalid_reviews_response");
      return {
        ...readPublicReview(r),
        businessId: r.businessId,
        businessTitle: r.businessTitle,
        version: r.version,
        hidden: r.hidden,
        withdrawn: r.withdrawn,
        guest: guest ? { confirmed: guest.confirmed as boolean } : null,
        proof: proof
          ? { decision: (proof.decision as "accepted" | "rejected" | null) ?? null }
          : null,
        reply: typeof r.reply === "string" ? r.reply : null,
      };
    }),
  };
}
export function createReviewsAdminApi(fetcher: typeof fetch = fetch): ReviewsAdminApi {
  async function request(
    path: string,
    body?: unknown,
    accountId?: string,
    signal?: AbortSignal,
    method?: string,
  ) {
    const response = await fetcher(`/api/reviews/admin${path}`, {
      method: method ?? (body ? "POST" : "GET"),
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(accountId ? { "X-AhiBizz-Account-ID": accountId } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const value = await response.json();
    if (!response.ok)
      throw new ReviewsClientError(
        typeof value?.code === "string" ? value.code : "REVIEWS_UNAVAILABLE",
        response.status,
      );
    return value;
  }
  return {
    list: async (page = 1, actor, signal) =>
      readReviewModerationPage(await request(`?page=${page}`, undefined, actor, signal)),
    moderate: async (id, body, actor) => {
      if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("invalid_review_id");
      return readReviewCommand(await request(`/${id}/moderate`, body, actor));
    },
    decideProof: async (id, accepted, actor) => {
      if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("invalid_review_id");
      await request(`/${id}/proof`, { accepted }, actor);
    },
    deleteGuest: async (id, actor) => {
      if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("invalid_review_id");
      await request(`/${id}/guest`, undefined, actor, undefined, "DELETE");
    },
  };
}
export function createReviewsApi(fetcher: typeof fetch = fetch): ReviewsApi {
  async function request(path: string, method = "GET", body?: unknown, accountId?: string) {
    const response = await fetcher(`/api/reviews${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(accountId ? { "X-AhiBizz-Account-ID": accountId } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const value = await response.json();
    if (!response.ok)
      throw new ReviewsClientError(
        typeof value?.code === "string" ? value.code : "REVIEWS_UNAVAILABLE",
        response.status,
      );
    return value;
  }
  const business = (value: string) => {
    if (!/^[a-f0-9-]{36}$/i.test(value)) throw new Error("invalid_business_id");
    return `/businesses/${encodeURIComponent(value)}`;
  };
  return {
    list: async (id, page = 1) => readReviewPage(await request(`${business(id)}?page=${page}`)),
    own: async (id) => {
      const value = await request(`${business(id)}/own`);
      if ((value as { anonymous?: unknown })?.anonymous === true)
        throw new ReviewsClientError("AUTHENTICATION_REQUIRED", 401);
      return readOwnReviewState(value);
    },
    save: async (id, body, actor) =>
      readReviewCommand(await request(`${business(id)}/own`, "PUT", body, actor)),
    withdraw: async (id, body, actor) =>
      readReviewCommand(await request(`${business(id)}/withdraw`, "POST", body, actor)),
    guest: async (id, body) => {
      const value = record(await request(`${business(id)}/guest`, "POST", body));
      if (value.sent !== true) throw new Error("invalid_reviews_response");
      return {
        sent: true,
        uploadToken:
          typeof value.uploadToken === "string" && /^[A-Za-z0-9_-]{43}$/.test(value.uploadToken)
            ? value.uploadToken
            : null,
      };
    },
    proof: async (file, owner) => {
      const member = "reviewId" in owner;
      if (member && !/^[a-f0-9-]{36}$/i.test(owner.reviewId)) throw new Error("invalid_review_id");
      const response = await fetcher(
        member ? `/api/reviews/proof?review=${owner.reviewId}` : "/api/reviews/proof",
        {
          method: "PUT",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": file.type,
            ...(member ? {} : { "X-AhiBizz-Upload-Token": owner.uploadToken }),
          },
          body: file,
        },
      );
      if (!response.ok) {
        const value = await response.json().catch(() => null);
        throw new ReviewsClientError(
          typeof value?.code === "string" ? value.code : "REVIEWS_UNAVAILABLE",
          response.status,
        );
      }
    },
    confirm: async (token) => {
      const value = record(await request("/guest/confirm", "POST", { token }));
      if (value.confirmed !== true || !id(value.businessId))
        throw new Error("invalid_reviews_response");
      return { businessId: value.businessId };
    },
  };
}

/**
 * The owner of a business reports a review he thinks is false (migration 0072, spec section
 * 5.8). The review stays visible until the administration removes it, with a reason its author
 * reads, or keeps it; it may also send an inspector when the review reveals a rule breach.
 */
export const reviewReportReasons = {
  no_such_guest: msg("Nismo imali ovog gosta"),
  inaccurate: msg("Netačni podaci"),
  insult: msg("Uvreda"),
  competitor: msg("Konkurencija"),
} as const;
export type ReviewReportReason = keyof typeof reviewReportReasons;
export const reviewReportReasonIds = Object.keys(reviewReportReasons) as ReviewReportReason[];
/** The same reasons as the administration reads them, in Bosnian only (docs/I18N.md). */
export const reviewComplaints: Record<ReviewReportReason, string> = {
  no_such_guest: "Vlasnik kaže da gost nije bio",
  inaccurate: "Vlasnik kaže da podaci nisu tačni",
  insult: "Vlasnik kaže da je to uvreda",
  competitor: "Vlasnik kaže da piše konkurencija",
};
export function reviewReportReason(value: unknown): value is ReviewReportReason {
  return typeof value === "string" && Object.hasOwn(reviewReportReasons, value);
}
/** Character bounds as the table counts them (char_length). */
export const reviewReportLimits = {
  explanation: [10, 800],
  /** The reason a removed review's author reads, or the note on a kept one. */
  decision: [2, 500],
} as const;
/** The owner may add one attachment within this many minutes of sending the report. */
export const reviewReportImageMinutes = 60;
export const reviewReportPageSize = 30;
export type ReviewReportStatus = "open" | "inspecting" | "removed" | "kept";
const reviewReportStatuses: readonly unknown[] = ["open", "inspecting", "removed", "kept"];
export type OwnReviewReports = {
  accountId: string;
  items: { reviewId: string; status: ReviewReportStatus }[];
};
export type ReviewReportAuthorKind = "member" | "guest-confirmed" | "guest-unconfirmed";
export type ReviewReportItem = {
  id: string;
  reviewId: string;
  businessId: string;
  businessTitle: string;
  city: string | null;
  rating: number;
  text: string;
  /** The author's name as the administration sees it; never an e-mail address. */
  authorName: string;
  authorKind: ReviewReportAuthorKind;
  /** The administration accepted the review's proof: "uz dokaz". */
  withProof: boolean;
  /** The review has a proof (receipt or photo), decided or not; only the administration sees it. */
  hasProof: boolean;
  reviewHidden: boolean;
  reason: ReviewReportReason;
  explanation: string;
  /** 0 or 1: the owner's attachment. */
  images: number;
  status: ReviewReportStatus;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  /** The latest inspection sent on this report, if any. */
  inspection: {
    id: string;
    status: "assigned" | "reported" | "warned" | "closed" | "cancelled";
    finding: "confirmed" | "all_fine" | null;
    visitedOn: string | null;
  } | null;
};
export type ReviewReportState = "open" | "resolved";
export type ReviewReportPage = {
  state: ReviewReportState;
  page: number;
  hasMore: boolean;
  openCount: number;
  items: ReviewReportItem[];
  operatorId: string;
};
function text(v: unknown, max: number): v is string {
  return typeof v === "string" && v.trim().length > 0 && v.length <= max;
}
function instant(v: unknown): v is string {
  return typeof v === "string" && Number.isFinite(Date.parse(v));
}
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function uuid(v: unknown): v is string {
  return typeof v === "string" && uuidPattern.test(v);
}
export function readOwnReviewReports(value: unknown): OwnReviewReports {
  const v = record(value);
  if (!id(v.accountId) || !Array.isArray(v.items) || v.items.length > 500)
    throw new Error("invalid_reviews_response");
  return {
    accountId: v.accountId,
    items: v.items.map((item) => {
      const r = record(item);
      if (!uuid(r.reviewId) || !reviewReportStatuses.includes(r.status))
        throw new Error("invalid_reviews_response");
      return { reviewId: r.reviewId, status: r.status as ReviewReportStatus };
    }),
  };
}
const inspectionStates: readonly unknown[] = [
  "assigned",
  "reported",
  "warned",
  "closed",
  "cancelled",
];
const authorKinds: readonly unknown[] = ["member", "guest-confirmed", "guest-unconfirmed"];
export function readReviewReportItem(value: unknown): ReviewReportItem {
  const v = record(value);
  const inspection = v.inspection === null ? null : record(v.inspection);
  if (
    !uuid(v.id) ||
    !uuid(v.reviewId) ||
    !uuid(v.businessId) ||
    !text(v.businessTitle, 120) ||
    !(v.city === null || text(v.city, 100)) ||
    !integer(v.rating, 1, 5) ||
    !text(v.text, 2000) ||
    !text(v.authorName, 100) ||
    !authorKinds.includes(v.authorKind) ||
    typeof v.withProof !== "boolean" ||
    typeof v.hasProof !== "boolean" ||
    typeof v.reviewHidden !== "boolean" ||
    !reviewReportReason(v.reason) ||
    !text(v.explanation, reviewReportLimits.explanation[1]) ||
    !integer(v.images, 0, 1) ||
    !reviewReportStatuses.includes(v.status) ||
    !instant(v.createdAt) ||
    !(v.decidedAt === null || instant(v.decidedAt)) ||
    !(v.decisionNote === null || text(v.decisionNote, reviewReportLimits.decision[1])) ||
    !(
      inspection === null ||
      (uuid(inspection.id) &&
        inspectionStates.includes(inspection.status) &&
        (inspection.finding === null ||
          inspection.finding === "confirmed" ||
          inspection.finding === "all_fine") &&
        (inspection.visitedOn === null || day(inspection.visitedOn)))
    )
  )
    throw new Error("invalid_reviews_response");
  return {
    id: v.id,
    reviewId: v.reviewId,
    businessId: v.businessId,
    businessTitle: v.businessTitle,
    city: v.city as string | null,
    rating: v.rating,
    text: v.text,
    authorName: v.authorName,
    authorKind: v.authorKind as ReviewReportAuthorKind,
    withProof: v.withProof,
    hasProof: v.hasProof,
    reviewHidden: v.reviewHidden,
    reason: v.reason,
    explanation: v.explanation,
    images: v.images,
    status: v.status as ReviewReportStatus,
    createdAt: v.createdAt,
    decidedAt: v.decidedAt as string | null,
    decisionNote: v.decisionNote as string | null,
    inspection: inspection
      ? {
          id: inspection.id as string,
          status: inspection.status as NonNullable<ReviewReportItem["inspection"]>["status"],
          finding: inspection.finding as "confirmed" | "all_fine" | null,
          visitedOn: inspection.visitedOn as string | null,
        }
      : null,
  };
}
export function readReviewReportPage(value: unknown): ReviewReportPage {
  const v = record(value);
  if (
    (v.state !== "open" && v.state !== "resolved") ||
    !integer(v.page, 0, 9999) ||
    typeof v.hasMore !== "boolean" ||
    !integer(v.openCount, 0, Number.MAX_SAFE_INTEGER) ||
    !Array.isArray(v.items) ||
    v.items.length > reviewReportPageSize ||
    !id(v.operatorId)
  )
    throw new Error("invalid_reviews_response");
  return {
    state: v.state,
    page: v.page,
    hasMore: v.hasMore,
    openCount: v.openCount,
    items: v.items.map(readReviewReportItem),
    operatorId: v.operatorId,
  };
}
export type ReviewReportInput = {
  reason: ReviewReportReason;
  explanation: string;
  idempotencyKey: string;
};
export type ReviewReportInspectionInput = {
  rule: string;
  brief: string;
  inspectorId: string;
  idempotencyKey: string;
};
export type ReviewReportsApi = {
  /** The owner's report; answers the report's id (also the one already open for that review). */
  report(reviewId: string, input: ReviewReportInput, accountId: string): Promise<{ id: string }>;
  /** One attachment, within an hour of the report, while it is open. */
  image(reportId: string, file: Blob, accountId: string): Promise<void>;
  own(businessId: string): Promise<OwnReviewReports>;
};
export type ReviewReportsAdminApi = {
  list(state: ReviewReportState, page?: number, signal?: AbortSignal): Promise<ReviewReportPage>;
  imagePath(id: string): string;
  remove(id: string, reason: string, accountId: string): Promise<void>;
  keep(id: string, note: string | null, accountId: string): Promise<void>;
  inspect(
    id: string,
    input: ReviewReportInspectionInput,
    accountId: string,
  ): Promise<{ id: string }>;
};
/** A refusal of a review report request: the code the server answered, and its details. */
export class ReviewReportClientError extends ReviewsClientError {
  constructor(
    code: string,
    status: number,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code, status);
  }
}
async function reportCall(
  fetcher: typeof fetch,
  path: string,
  method: string,
  body?: unknown,
  accountId?: string,
  signal?: AbortSignal,
) {
  const json = body !== undefined && !(body instanceof Blob);
  const response = await fetcher(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: {
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(body instanceof Blob ? { "Content-Type": body.type } : {}),
      ...(accountId ? { "X-AhiBizz-Account-ID": accountId } : {}),
    },
    ...(body === undefined ? {} : { body: json ? JSON.stringify(body) : (body as Blob) }),
  });
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const details =
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    throw new ReviewReportClientError(
      typeof details.code === "string" ? details.code : "REVIEWS_UNAVAILABLE",
      response.status,
      details,
    );
  }
  return value;
}
function uuidSegment(value: string) {
  if (!uuidPattern.test(value)) throw new Error("invalid_review_report_id");
  return value;
}
export function createReviewReportsApi(fetcher: typeof fetch = fetch): ReviewReportsApi {
  return {
    async report(reviewId, input, accountId) {
      const value = record(
        await reportCall(
          fetcher,
          `/api/reviews/${uuidSegment(reviewId)}/report`,
          "POST",
          input,
          accountId,
        ),
      );
      if (!uuid(value.id)) throw new Error("invalid_reviews_response");
      return { id: value.id };
    },
    async image(reportId, file, accountId) {
      await reportCall(
        fetcher,
        `/api/reviews/reports/${uuidSegment(reportId)}/image`,
        "PUT",
        file,
        accountId,
      );
    },
    own: async (businessId) =>
      readOwnReviewReports(
        await reportCall(
          fetcher,
          `/api/reviews/businesses/${uuidSegment(businessId)}/reports/own`,
          "GET",
        ),
      ),
  };
}
export function createReviewReportsAdminApi(fetcher: typeof fetch = fetch): ReviewReportsAdminApi {
  const base = "/api/admin/review-reports";
  return {
    list: async (state, page = 0, signal) =>
      readReviewReportPage(
        await reportCall(
          fetcher,
          `${base}?state=${state === "resolved" ? "resolved" : "open"}&page=${Number.isInteger(page) && page >= 0 ? page : 0}`,
          "GET",
          undefined,
          undefined,
          signal,
        ),
      ),
    imagePath: (id) => `${base}/${uuidSegment(id)}/image`,
    async remove(id, reason, accountId) {
      await reportCall(fetcher, `${base}/${uuidSegment(id)}/remove`, "POST", { reason }, accountId);
    },
    async keep(id, note, accountId) {
      await reportCall(
        fetcher,
        `${base}/${uuidSegment(id)}/keep`,
        "POST",
        note === null ? {} : { note },
        accountId,
      );
    },
    async inspect(id, input, accountId) {
      const value = record(
        await reportCall(fetcher, `${base}/${uuidSegment(id)}/inspect`, "POST", input, accountId),
      );
      if (!uuid(value.id)) throw new Error("invalid_reviews_response");
      return { id: value.id };
    },
  };
}
