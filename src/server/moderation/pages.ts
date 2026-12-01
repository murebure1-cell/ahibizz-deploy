import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountAccessError } from "../auth/accounts";
import { getModerationServices, type ModerationServices } from ".";
import { ModerationError } from "./validation";

export type PageRead<T> = { value: T; status: 200 } | { value: null; status: number };

/**
 * A moderation page's read on the server. Without a session the page sends the visitor to sign
 * in and come back; any other refusal is returned as its status for the page to say (403 for an
 * account that is not the administration or not an inspector, 404 for what does not exist).
 * Anything else, the database most likely, is 503: said as unavailable, never as gone.
 */
export async function readModerationPage<T>(
  returnPath: string,
  read: (services: ModerationServices, requestHeaders: Headers) => Promise<T>,
): Promise<PageRead<T>> {
  let status = 503;
  try {
    const services = getModerationServices();
    if (services) return { value: await read(services, await headers()), status: 200 };
  } catch (error) {
    if (error instanceof AccountAccessError || error instanceof ModerationError)
      status = error.status;
  }
  if (status === 401) redirect(`/prijava?nastavi=${encodeURIComponent(returnPath)}`);
  return { value: null, status };
}

/** The administration's pages send any other signed-in account to its own area. */
export async function readAdministrationPage<T>(
  returnPath: string,
  read: (services: ModerationServices, requestHeaders: Headers) => Promise<T>,
): Promise<PageRead<T>> {
  const result = await readModerationPage(returnPath, read);
  if (result.status === 403) redirect("/nalog");
  return result;
}
