import { createSign } from "node:crypto";
import { failed, unavailableCause, worked } from "../system-log";

/**
 * Push to the native Android app through Firebase Cloud Messaging (HTTP v1), signed with a
 * Firebase service account kept in the server's environment. With any of the three values
 * missing native sending is off and nothing else changes. Neither a device token nor the key is
 * ever logged.
 */
export type FcmConfiguration = { projectId: string; clientEmail: string; privateKey: string };
export type FcmPayload = {
  kind: string;
  id: string;
  activityId?: string;
  threadId?: string;
  /** The account it is for, among those signed in on the phone. */
  accountId?: string;
  /** What is shown: the bell's own title and sentence. Without it the generic words stand. */
  notice?: { title: string; text: string };
  /** What waits for the administration (account_activity, kind admin). */
  admin?: string;
  about?:
    | "friend-request"
    | "friend-accepted"
    | "offer"
    | "job"
    | "partnership"
    | "badge"
    | "suggestion";
};
export type FcmOutcome = "accepted" | "unregistered" | "retry" | "failed";

export function readFcmConfiguration(
  env: Record<string, string | undefined> = process.env,
): FcmConfiguration | null {
  const projectId = env.FCM_PROJECT_ID?.trim(),
    clientEmail = env.FCM_CLIENT_EMAIL?.trim(),
    // A key pasted on one line carries its line breaks as the two characters "\n".
    privateKey = env.FCM_PRIVATE_KEY?.trim().replaceAll("\\n", "\n");
  if (!projectId || !clientEmail || !privateKey) return null;
  if (!/^[a-z0-9-]{4,40}$/.test(projectId)) return null;
  return { projectId, clientEmail, privateKey };
}

const scope = "https://www.googleapis.com/auth/firebase.messaging";
const tokenAddress = "https://oauth2.googleapis.com/token";
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The signed statement Google exchanges for an access token; it lives one hour. */
export function fcmAssertion(config: FcmConfiguration, nowSeconds: number): string {
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({
    iss: config.clientEmail,
    scope,
    aud: tokenAddress,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  })}`;
  return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(config.privateKey, "base64url")}`;
}

// The generic words the browser's notification shows, for what the bell no longer has.
const words = ({ kind, about }: FcmPayload) =>
  about === "friend-request"
    ? "Imaš novi zahtjev za prijateljstvo."
    : about === "friend-accepted"
      ? "Tvoj zahtjev za prijateljstvo je prihvaćen."
      : about === "offer"
        ? "Nova akcija na AhiBizzu."
        : about === "job"
          ? "Imaš novu obavijest o poslu."
          : about === "partnership"
            ? "Imaš novu obavijest o saradnji."
            : about === "badge"
              ? "Tvoja djelatnost je osvojila novi bedž."
              : about === "suggestion"
                ? "Imaš nešto novo na AhiBizzu."
                : kind === "activity"
                  ? "Imaš novu obavijest."
                  : "Imaš novu poruku.";

/** The channel the app makes, with sound and vibration; a channel's settings never change after it is made. */
export const nativePushChannel = "ahibizz-obavijesti";

/**
 * One message for one device. It is a data message in the shape the app's notification library
 * reads: `title` and `message` are shown, `body` reaches the app when the notification is tapped.
 */
export function fcmRequest(projectId: string, token: string, { notice, ...payload }: FcmPayload) {
  return {
    url: `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
    body: {
      message: {
        token,
        data: {
          title: notice?.title ?? "AhiBizz",
          message: notice?.text ?? words(payload),
          channelId: nativePushChannel,
          body: JSON.stringify(payload),
        },
        // A phone that was off or without a network still gets it within a day.
        android: { priority: "HIGH", ttl: "86400s" },
      },
    },
  };
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export function createFcmSender(
  config: FcmConfiguration,
  fetcher: Fetch = fetch,
  now: () => number = Date.now,
) {
  let access: { token: string; until: number } | null = null;
  async function accessToken() {
    if (access && access.until > now()) return access.token;
    const response = await fetcher(tokenAddress, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: fcmAssertion(config, Math.floor(now() / 1000)),
      }).toString(),
      signal: AbortSignal.timeout(8000),
    });
    const data = response.ok
      ? ((await response.json()) as { access_token?: unknown; expires_in?: unknown })
      : null;
    if (typeof data?.access_token !== "string") return null;
    const seconds = typeof data.expires_in === "number" ? data.expires_in : 3600;
    access = { token: data.access_token, until: now() + (seconds - 60) * 1000 };
    return access.token;
  }
  return async function send(token: string, payload: FcmPayload): Promise<FcmOutcome> {
    try {
      const bearer = await accessToken();
      if (!bearer) {
        failed("android", "Google refused the service account");
        return "retry";
      }
      const request = fcmRequest(config.projectId, token, payload);
      const response = await fetcher(request.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
        body: JSON.stringify(request.body),
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        worked("android");
        return "accepted";
      }
      // The app was removed or its token replaced: the device is forgotten. Only the service's
      // own word for it counts; a bare 404 (a wrong project id) must not empty the table.
      const failure = (await response.json().catch(() => null)) as {
        error?: { details?: { errorCode?: unknown }[] };
      } | null;
      if (
        Array.isArray(failure?.error?.details) &&
        failure.error.details.some((detail) => detail?.errorCode === "UNREGISTERED")
      )
        return "unregistered";
      if (response.status === 401) access = null;
      // A wrong key or project id must not fail without a trace; the status only, never the token.
      console.error(`FCM refused a message: ${response.status}`);
      failed("android", `HTTP ${response.status}`);
      return response.status === 401 || response.status === 429 || response.status >= 500
        ? "retry"
        : "failed";
    } catch (error) {
      failed("android", unavailableCause(error));
      return "retry";
    }
  };
}

const runtime = globalThis as typeof globalThis & {
  __ahiFcmSender?: { key: string; send: ReturnType<typeof createFcmSender> };
};
/** The sender for the configured service account, or null while native sending is off. */
export function getFcmSender() {
  const config = readFcmConfiguration();
  if (!config) return null;
  const key = `${config.projectId}\n${config.clientEmail}`;
  if (runtime.__ahiFcmSender?.key !== key)
    runtime.__ahiFcmSender = { key, send: createFcmSender(config) };
  return runtime.__ahiFcmSender.send;
}
