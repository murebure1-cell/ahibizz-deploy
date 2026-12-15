import { msg } from "./i18n/translate";
export class ConnectionRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super("Connection request could not be completed.");
  }
}
export async function connectionRequest(
  path: string,
  options: RequestInit = {},
): Promise<Record<string, unknown>> {
  if (
    !/^(?:people(?:\?|\/|$)|connections(?:\?|\/|$)|visibility$)/.test(path) ||
    path.includes("..") ||
    path.includes("#")
  )
    throw new ConnectionRequestError(400, "INVALID_CONNECTION_INPUT");
  const response = await fetch(`/api/connections/${path}`, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || typeof result !== "object" || Array.isArray(result))
    throw new ConnectionRequestError(
      response.status,
      typeof result?.code === "string" ? result.code : "CONNECTIONS_UNAVAILABLE",
    );
  return result;
}
/** The signed session remains authoritative; this only binds a mounted workspace to its actor. */
export function connectionAccountRequest(
  request: typeof connectionRequest,
  expectedAccountId: string | undefined,
  path: string,
  options: RequestInit = {},
): Promise<Record<string, unknown>> {
  if (typeof expectedAccountId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(expectedAccountId))
    return Promise.reject(new ConnectionRequestError(401, "ACCOUNT_IDENTITY_CHANGED"));
  const headers = new Headers(options.headers);
  headers.set("X-AhiBizz-Account-ID", expectedAccountId);
  return request(path, { ...options, headers });
}
export function connectionError(error: unknown): string {
  const code = error instanceof ConnectionRequestError ? error.code : "";
  if (code === "AUTHENTICATION_REQUIRED") return msg("Prijavi se ponovo.");
  if (code === "ACCOUNT_IDENTITY_CHANGED") return msg("Prijavi se ponovo svojim nalogom.");
  if (code === "PUBLIC_PROFILE_REQUIRED") return msg("Prvo uključi javni profil u svom nalogu.");
  if (code === "CONTACT_UNAVAILABLE")
    return msg("Kontakt trenutno nije dostupan. Osvježi stranicu ili pokušaj za nekoliko minuta.");
  if (["PERSON_NOT_FOUND", "NOT_FOUND"].includes(code)) return msg("Profil nije javno dostupan.");
  if (
    [
      "VERSION_CONFLICT",
      "CONNECTION_CONFLICT",
      "INVALID_TRANSITION",
      "CONNECTION_ALREADY_EXISTS",
      "CONNECTION_ACTION_NOT_ALLOWED",
    ].includes(code)
  )
    return msg("Zahtjev je izmijenjen. Učitaj trenutni pregled.");
  if (code === "INVALID_CONNECTION_INPUT") return msg("Provjeri unesene podatke.");
  return msg("Promjena nije potvrđena. Pokušaj ponovo ili učitaj trenutni pregled.");
}
