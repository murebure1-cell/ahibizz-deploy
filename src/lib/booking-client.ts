import { msg } from "./i18n/translate";

export class BookingRequestError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super("Booking request could not be completed.");
  }
}
export async function bookingRequest(path: string, options: RequestInit = {}) {
  const response = await fetch(`/api/booking/${path}`, {
    ...options,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== "object")
    throw new BookingRequestError(data?.code ?? "BOOKING_UNAVAILABLE", response.status);
  return data;
}

export function bookingActorRequest(
  expectedAccountId: string | undefined,
  request: typeof bookingRequest = bookingRequest,
): typeof bookingRequest {
  return (path, options = {}) => {
    if (!expectedAccountId || !/^[A-Za-z0-9_-]{1,128}$/.test(expectedAccountId))
      return Promise.reject(new BookingRequestError("ACCOUNT_IDENTITY_CHANGED", 401));
    const headers = new Headers(options.headers);
    headers.set("X-AhiBizz-Account-ID", expectedAccountId);
    return request(path, { ...options, headers });
  };
}

export function bookingAccessDenied(failure: unknown): failure is BookingRequestError {
  return failure instanceof BookingRequestError && [401, 403].includes(failure.status);
}

/** Resolve a public form's signed actor only after an explicit booking attempt. */
export async function bookingAccountId(): Promise<string> {
  const response = await fetch("/api/account", {
    credentials: "same-origin",
    cache: "no-store",
    mode: "same-origin",
    redirect: "error",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new BookingRequestError(
      typeof data?.code === "string" ? data.code : "BOOKING_UNAVAILABLE",
      response.status,
    );
  if (typeof data?.account?.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(data.account.id))
    throw new BookingRequestError("BOOKING_UNAVAILABLE", 503);
  return data.account.id;
}
export function bookingWrite(method: string, body: unknown, idempotencyKey?: string): RequestInit {
  return {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
  };
}
export function bookingError(error: unknown) {
  const code = error instanceof BookingRequestError ? error.code : "";
  if (code === "AUTHENTICATION_REQUIRED") return msg("Prijavi se da nastaviš.");
  if (code === "ACCOUNT_IDENTITY_CHANGED") return msg("Prijavi se ponovo svojim nalogom.");
  if (["ACCOUNT_PENDING_APPROVAL", "EMAIL_NOT_VERIFIED", "ACCOUNT_SUSPENDED"].includes(code))
    return msg("Nalog još nema pristup zakazivanju.");
  if (["SLOT_UNAVAILABLE", "BOOKING_CONFLICT"].includes(code))
    return msg("Termin je u međuvremenu zauzet. Izaberi drugi.");
  if (code === "VERSION_CONFLICT")
    return msg("Podaci su izmijenjeni. Osvježi pregled i pokušaj ponovo.");
  if (code === "SELF_BOOKING_NOT_ALLOWED")
    return msg("Za svoj posao dodaj ručni termin u kalendaru.");
  if (code === "MESSAGING_BLOCKED") return msg("Ovoj djelatnosti ne možeš poslati zahtjev.");
  if (code === "TOO_MANY_WAITING_REQUESTS")
    return msg(
      "Već imaš pet zahtjeva koji kod ove djelatnosti čekaju odgovor. Sačekaj odgovor ili otkaži jedan od njih.",
    );
  if (code === "TOO_MANY_REQUESTS")
    return msg("Previše zahtjeva u jednom satu. Pokušaj malo kasnije.");
  if (code === "BOOKING_DISABLED")
    return msg("Termini trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.");
  if (code === "BOOKING_SERVICE_NOT_FOUND") return msg("Usluga više nije dostupna. Izaberi drugu.");
  if (code === "BOOKING_STAFF_UNAVAILABLE")
    return msg("Ova osoba više nije dostupna. Izaberi ponovo.");
  if (code === "BOOKING_STAFF_REQUIRED") return msg("Izaberi ko radi uslugu.");
  if (code === "BOOKING_CONFIGURATION_CHANGED")
    return msg("Usluge ili raspored su izmijenjeni. Provjeri novi odabir.");
  if (code === "INVALID_BOOKING_INPUT" || code === "UNEXPECTED_FIELD")
    return msg("Provjeri unesene podatke.");
  if (code === "BOOKING_NOT_FOUND" || code === "BUSINESS_NOT_FOUND")
    return msg("Termin ili djelatnost nisu dostupni.");
  if (code === "INVALID_BOOKING_TRANSITION")
    return msg("Ova promjena više nije dostupna za taj termin.");
  return msg("Zahtjev nije uspio. Pokušaj ponovo.");
}
