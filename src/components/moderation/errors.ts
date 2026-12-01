import { msg } from "../../lib/i18n/translate";
import { ModerationClientError } from "../../lib/moderation";
import { ReviewsClientError } from "../../lib/reviews";

const byCode: Record<string, string> = {
  ACCOUNT_IDENTITY_CHANGED: msg("Prijava je istekla. Prijavi se ponovo."),
  AUTHENTICATION_REQUIRED: msg("Prijava je istekla. Prijavi se ponovo."),
  REPORT_CHANGED: msg("Stanje se u međuvremenu promijenilo. Osvježi stranicu."),
  TASK_CHANGED: msg("Stanje se u međuvremenu promijenilo. Osvježi stranicu."),
  WARNING_CONFLICT: msg("Stanje se u međuvremenu promijenilo. Osvježi stranicu."),
  IDEMPOTENCY_CONFLICT: msg("Stanje se u međuvremenu promijenilo. Osvježi stranicu."),
  INSPECTOR_UNAVAILABLE: msg("Ovaj inspektor trenutno ne može primiti zadatak."),
  BUSINESS_SUSPENDED: msg("Djelatnost je suspendovana."),
  ADMINISTRATION_BUSINESS: msg("Djelatnost administracije ne dobija opomene."),
  INSPECTOR_ACCOUNT_INVALID: msg(
    "Inspektor može biti samo odobren lični nalog s potvrđenim emailom.",
  ),
  APPROVAL_CONFLICT: msg("Nalog nije aktivan."),
  OWNER_TARGET_FORBIDDEN: msg("Ovaj nalog se ne može suspendovati."),
  VISIT_DATE_INVALID: msg("Datum posjete ne može biti u budućnosti ni prije zadatka."),
  RATE_LIMITED: msg("Previše prijava. Pokušaj kasnije."),
  REPORTS_FULL: msg("Previše prijava. Pokušaj kasnije."),
  APP_CLOSED: msg("Prijave se primaju kad se AhiBizz otvori."),
  REPORT_TARGET_UNAVAILABLE: msg("Ova djelatnost se trenutno ne može prijaviti."),
  IMAGE_WINDOW_CLOSED: msg("Dokaz se dodaje najkasnije 24 sata nakon opomene."),
  IMAGE_EXISTS: msg("Ova fotografija je već dodana."),
  MEDIA_INVALID: msg("Fotografija mora biti JPEG, PNG ili WebP do 4 MB."),
  MEDIA_TOO_LARGE: msg("Fotografija mora biti JPEG, PNG ili WebP do 4 MB."),
  REQUEST_TOO_LARGE: msg("Fotografija mora biti JPEG, PNG ili WebP do 4 MB."),
  INVALID_CONTENT_TYPE: msg("Fotografija mora biti JPEG, PNG ili WebP do 4 MB."),
  INVALID_REQUEST: msg("Provjeri unesene podatke."),
  INVALID_REVIEW_INPUT: msg("Provjeri unesene podatke."),
  REPORT_EXISTS: msg("Ova recenzija je već prijavljena."),
  REVIEW_NOT_FOUND: msg("Recenzija više nije vidljiva."),
  ATTACHMENT_WINDOW_CLOSED: msg("Prilog se dodaje najkasnije sat nakon prijave."),
};

/** What a refused moderation request says to the person, by the code the server answered. */
export function moderationErrorText(error: unknown): string {
  // The review reports' client (src/lib/reviews.ts) answers with the same codes.
  if (error instanceof ModerationClientError || error instanceof ReviewsClientError) {
    const known = byCode[error.code];
    if (known) return known;
    if (error.status === 401) return byCode.AUTHENTICATION_REQUIRED as string;
    if (error.status === 403) return msg("Nemaš pristup ovoj radnji.");
  }
  return msg("Zahtjev nije uspio. Pokušaj ponovo.");
}

/** A fresh key for one decision, so a retry after a lost answer is not done twice. */
export function idempotencyKey(): string {
  return crypto.randomUUID();
}
