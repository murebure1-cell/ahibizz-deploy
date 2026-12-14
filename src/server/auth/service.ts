import { betterAuth } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getOAuthState,
  sessionMiddleware,
} from "better-auth/api";
import { multiSession } from "better-auth/plugins";
import { Pool } from "pg";
import { startFreeTerm } from "../billing/free-term";
import { deviceLabel, queueNotice, recordSignInDevice } from "../notice-mail";
import { openProfileAtEntry } from "../people-first-profile";
import { recordFirstAccess } from "../preregistration/access";
import { awaitsFirstPassword, confirmPreregisteredEmail } from "../preregistration/confirm";
import { createAppHandoff } from "./app-handoff";
import { authOrigin, authSecret, type GoogleConfiguration, readAuthConfiguration } from "./config";
import { type AuthIngressConfiguration, authIpAddressHeaders } from "./ingress";
import { type AuthEmailSender, createSmtpSender, guardedAuthEmailSender } from "./mail";
import { acceptsCurrentRules, recordRulesAcceptance } from "./rules-consent";

export { AuthConfigurationError, readAuthConfiguration } from "./config";
export type { AuthEmail, AuthEmailSender } from "./mail";
export type AccountRole = "member" | "owner";
export type AccountApproval = "pending" | "approved" | "suspended";
export type CurrentAuthUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: AccountRole;
  approval: AccountApproval;
};

/** Read the current database row; never authorize from browser fields or a cached user snapshot. */
export async function readCurrentAuthUser(pool: Pool, id: string): Promise<CurrentAuthUser | null> {
  if (typeof id !== "string" || id.length < 1 || id.length > 128) return null;
  const result = await pool.query<CurrentAuthUser>(
    'SELECT id, name, email, "emailVerified", role, approval FROM auth_user WHERE id = $1 LIMIT 1',
    [id],
  );
  const user = result.rows[0];
  if (
    !user ||
    typeof user.emailVerified !== "boolean" ||
    !["member", "owner"].includes(user.role) ||
    !["pending", "approved", "suspended"].includes(user.approval)
  )
    return null;
  return user;
}

/** The provider of an OAuth callback; Better Auth reports the path as a pattern or as sent. */
export function oauthCallbackProvider(
  context: { path?: string; params?: Record<string, unknown> } | null | undefined,
): string | null {
  const path = context?.path;
  if (!path?.startsWith("/callback/")) return null;
  const id = context?.params?.id ?? path.slice("/callback/".length);
  return typeof id === "string" && id !== ":id" ? id : null;
}

/**
 * How many accounts one device may keep signed in at once: a person's own account and the
 * "AhiBizz administracija" account, with room for one more.
 */
export const deviceAccountLimit = 3;

/**
 * Keeps the current session among the device's accounts. A session that began before switching
 * existed has no device-account cookie, so it would be lost when a second account signs in.
 * Called by the server only; the HTTP surface (auth-http.ts) never routes to it.
 */
const rememberDeviceSession = {
  id: "ahibizz-device-session",
  endpoints: {
    rememberDeviceSession: createAuthEndpoint(
      "/device-session/remember",
      { method: "POST", requireHeaders: true, use: [sessionMiddleware] },
      async (context) => {
        const token = context.context.session.session.token;
        const cookie = context.context.authCookies.sessionToken;
        const name = `${cookie.name}_multi-${token.toLowerCase()}`;
        if (!(await context.getSignedCookie(name, context.context.secret)))
          await context.setSignedCookie(name, token, context.context.secret, cookie.attributes);
        return context.json({ ok: true });
      },
    ),
  },
};

export function createAuthService(options: {
  pool: Pool;
  baseURL: string;
  secret: string;
  sendEmail: AuthEmailSender;
  production?: boolean;
  ingress?: AuthIngressConfiguration | null;
  /**
   * Raise the per-path limits when no client IP is trusted. Without one, Better Auth keeps a
   * single bucket per path for everybody, so ten sign-ins a minute would lock out the whole
   * platform. Only for callers that also enforce per-address limits (handleAuthRequest).
   */
  sharedBucketCeilings?: boolean;
  /**
   * Opens a member's personal profile at the first entry (server/people-first-profile.ts). The
   * running app turns it on; a service built without it leaves profiles as their owners set them.
   */
  openProfileAtEntry?: boolean;
  /** Google sign-in; accounts it creates still wait for administrator approval. */
  google?: GoogleConfiguration | null;
}) {
  const production = options.production ?? process.env.NODE_ENV === "production";
  const baseURL = authOrigin(options.baseURL, production);
  const secret = authSecret(options.secret);
  const ipAddressHeaders = authIpAddressHeaders(options.ingress);
  const shared = Boolean(options.sharedBucketCeilings) && ipAddressHeaders.length === 0;
  const sendEmail = guardedAuthEmailSender(baseURL, options.sendEmail);
  const google = options.google ?? null;
  // Set once the service stands: the hook below asks the service itself for a recovery link.
  let requestFirstPassword: ((email: string) => Promise<unknown>) | undefined;
  // Accounts whose reset, now running, sets the first password of a pre-registration: that is
  // no change to tell. Filled just before the reset and read by its own hook, in one request.
  const firstPasswords = new Map<string, number>();
  const auth = betterAuth({
    appName: "AhiBizz",
    baseURL,
    basePath: "/api/auth",
    secret,
    ...(google
      ? {
          socialProviders: {
            google: {
              clientId: google.clientId,
              clientSecret: google.clientSecret,
              prompt: "select_account" as const,
            },
          },
        }
      : {}),
    database: options.pool,
    trustedOrigins: [baseURL],
    logger: { disabled: true },
    telemetry: { enabled: false },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) =>
        sendEmail({ kind: "password-reset", to: user.email, url }),
      // An account made by the import of pre-registrations has no password and an unconfirmed
      // address. The recovery link is how its person gets in: it sets the first password, and
      // having received it at the address confirms the address. The password is already set
      // when this runs, so a failure here must not turn the answer into an error; the person
      // can still confirm by the ordinary link.
      onPasswordReset: async ({ user }, request) => {
        try {
          await confirmPreregisteredEmail(options.pool, user.id);
          // Her first access, with the app open: Basic's free first year starts (migration 0078).
          await recordFirstAccess(options.pool, user.id);
          // Every other member: the free first year of Basic starts with the app open (0079).
          await startFreeTerm(options.pool, user.id);
        } catch {
          console.error("Pre-registered address could not be confirmed after a password reset.");
        }
        const first = firstPasswords.has(user.id);
        firstPasswords.delete(user.id);
        if (first) return;
        try {
          await queueNotice(options.pool, "password-changed", user.id, {
            deviceLabel: deviceLabel(request?.headers.get("user-agent")),
          });
        } catch {
          console.error("Password change notice could not be queued.");
        }
      },
      // Registering with an address that already has an account answers as if it had worked and
      // sends nothing. For a person the import of pre-registrations brought in that would be a
      // dead end: she has an account and no password. She gets the ordinary recovery e-mail
      // instead, whose link sets her first password. Every other existing address keeps the
      // silence. The same limits as on registration apply, since this is reached only through it.
      onExistingUserSignUp: async ({ user }) => {
        try {
          if (await awaitsFirstPassword(options.pool, user.id))
            await requestFirstPassword?.(user.email);
        } catch {
          console.error("Recovery e-mail for a pre-registered account could not be requested.");
        }
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: 3600,
      sendVerificationEmail: async ({ user, url }) =>
        sendEmail({ kind: "verification", to: user.email, url }),
    },
    user: {
      modelName: "auth_user",
      additionalFields: {
        role: { type: ["member", "owner"], required: true, defaultValue: "member", input: false },
        approval: {
          type: ["pending", "approved", "suspended"],
          required: true,
          defaultValue: "pending",
          input: false,
        },
      },
      changeEmail: { enabled: false },
      deleteUser: { enabled: false },
    },
    session: {
      modelName: "auth_session",
      cookieCache: { enabled: false },
      expiresIn: 30 * 86400,
      updateAge: 86400,
    },
    account: {
      modelName: "auth_account",
      // Google is the only configured provider. On the first link, both Google and the
      // existing local account must have confirmed the matching address.
      accountLinking: google
        ? { enabled: true, requireLocalEmailVerified: true }
        : { enabled: false },
    },
    verification: { modelName: "auth_verification" },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "auth_rate_limit",
      window: 60,
      max: shared ? 600 : 100,
      // With a trusted client IP these are per-visitor limits. Without one they are platform-wide
      // flood ceilings, and createEmailRateLimiter limits each address instead.
      customRules: {
        "/sign-in/email": { window: 60, max: shared ? 120 : 10 },
        "/sign-up/email": { window: 60, max: shared ? 30 : 5 },
        "/request-password-reset": { window: 60, max: shared ? 30 : 5 },
        "/send-verification-email": { window: 60, max: shared ? 30 : 5 },
        // Starting Google sign-in sends no password; the provider limits its own attempts.
        "/sign-in/social": { window: 60, max: shared ? 120 : 10 },
        // A code is 256 random bits and single-use, so nothing here can be guessed. With a
        // trusted client IP each visitor gets ten tries a minute. Without one the library keeps a
        // single bucket for everybody, which two requests a second would keep full: nobody could
        // finish signing in to the app. So in that case this path has no library limit.
        "/app-handoff/exchange": shared ? false : { window: 60, max: 10 },
      },
    },
    advanced: {
      useSecureCookies: production,
      defaultCookieAttributes: { httpOnly: true, secure: production, sameSite: "lax", path: "/" },
      trustedProxyHeaders: false,
      ipAddress: { ipAddressHeaders, disableIpTracking: false },
    },
    // Several accounts signed in on one device, one of them active. Session tokens stay in
    // signed, httpOnly cookies; only server code lists or switches them (device-accounts.ts).
    // The native app signs in through the website with a one-time code (app-handoff.ts).
    plugins: [
      multiSession({ maximumSessions: deviceAccountLimit }),
      rememberDeviceSession,
      createAppHandoff(options.pool),
    ],
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (context.path === "/reset-password") {
          const token = context.body?.token ?? context.query?.token;
          try {
            const found =
              typeof token === "string" && token.length <= 256
                ? await context.context.internalAdapter.findVerificationValue(
                    `reset-password:${token}`,
                  )
                : null;
            const now = Date.now();
            for (const [id, at] of firstPasswords) if (now - at > 60_000) firstPasswords.delete(id);
            if (found?.value && (await awaitsFirstPassword(options.pool, found.value)))
              firstPasswords.set(found.value, now);
          } catch {
            // The reset itself decides whether the link is valid; the notice is only a courtesy.
          }
        }
        if (
          ["/sign-up/email", "/update-user"].includes(context.path) &&
          context.body &&
          ["role", "approval", "emailVerified"].some((key) => Object.hasOwn(context.body, key))
        ) {
          throw new APIError("BAD_REQUEST", {
            code: "UNEXPECTED_FIELD",
            message: "Ova polja naloga nije moguće mijenjati.",
          });
        }
        // Registration has its own step for the community rules (owner, 2026-12-12): an account
        // is made only with the version in force, the one the person has just accepted there.
        if (context.path === "/sign-up/email" && !acceptsCurrentRules(context.body?.rulesVersion)) {
          throw new APIError("CONFLICT", {
            code: "RULES_VERSION_CHANGED",
            message: "Registracija traži prihvatanje važećih pravila zajednice.",
          });
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // A new account is active at once (the owner's decision of 2026-12-06): it can sign in
          // as soon as its address is confirmed, and the administration looks at new accounts
          // afterwards and suspends one that is not genuine. Only an account created in the Google
          // callback keeps the address Google itself confirmed; email sign-ups confirm by link.
          // "pending" remains for accounts that waited before that day.
          before: async (user, context) => ({
            data: {
              role: "member",
              approval: "approved",
              emailVerified:
                Boolean(google) &&
                oauthCallbackProvider(context) === "google" &&
                user.emailVerified === true,
            },
          }),
          // The rules accepted in the registration form's own step are written as soon as the
          // account stands, with their version and the time. Only a new account gets the row,
          // and only when its registration carried the version in force: by email in the
          // request itself, by Google in the state that went to Google and came back. An
          // account that existed before signs in without passing here. The account is already
          // saved when this runs, so a failure must not turn the answer into an error (the
          // confirmation e-mail is sent after this); the account then stands without the row,
          // like one from before the step, and CommunityRulesPrompt asks it where that runs.
          after: async (user, context) => {
            try {
              const version =
                context?.path === "/sign-up/email"
                  ? context.body?.rulesVersion
                  : google && oauthCallbackProvider(context) === "google"
                    ? (await getOAuthState())?.rulesVersion
                    : undefined;
              if (acceptsCurrentRules(version)) await recordRulesAcceptance(options.pool, user.id);
            } catch {
              console.error("Community rules acceptance could not be recorded at registration.");
            }
          },
        },
        update: {
          before: async (user) => {
            if (Object.hasOwn(user, "role") || Object.hasOwn(user, "approval")) {
              throw new APIError("FORBIDDEN", { message: "Promjena pristupa nije dostupna." });
            }
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            let user: CurrentAuthUser | null;
            try {
              user = await readCurrentAuthUser(options.pool, session.userId);
            } catch {
              throw new APIError("SERVICE_UNAVAILABLE", {
                message: "Prijava trenutno nije dostupna.",
              });
            }
            if (!user?.emailVerified || user.approval !== "approved") {
              const code =
                user?.approval === "suspended" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_PENDING_APPROVAL";
              throw new APIError("FORBIDDEN", {
                code,
                message: "Prijava nije dostupna za ovaj nalog.",
              });
            }
            // A pre-registered person's first sign-in with the app open, when her password was
            // set before the opening (or she came in by Google): the free year starts here.
            await recordFirstAccess(options.pool, session.userId).catch(() => {});
            await startFreeTerm(options.pool, session.userId).catch(() => {});
            // The personal profile is public from the first entry (server/people-first-profile.ts).
            if (options.openProfileAtEntry)
              await openProfileAtEntry(options.pool, session.userId).catch(() => {});
          },
          // "Prijava s novog uređaja" (migration 0077). The session already stands; a failure
          // here must not undo the sign-in.
          after: async (session) => {
            try {
              await recordSignInDevice(options.pool, session.userId, session.userAgent);
            } catch {
              console.error("Sign-in device could not be recorded.");
            }
          },
        },
      },
    },
  });
  requestFirstPassword = (email) =>
    auth.api.requestPasswordReset({ body: { email, redirectTo: "/nova-lozinka" } });
  return auth;
}

export type AuthService = ReturnType<typeof createAuthService>;
let service: AuthService | undefined;
let servicePool: Pool | undefined;

/** No database, auth instance or SMTP transport is created during module import/build. */
export function getAuthService(): AuthService | null {
  if (service) return service;
  const configuration = readAuthConfiguration();
  if (!configuration) return null;
  const pool = new Pool(configuration.database);
  pool.on("error", () => console.error("Authentication database reported a background error."));
  service = createAuthService({
    openProfileAtEntry: true,
    pool,
    ...configuration,
    sendEmail: createSmtpSender(configuration.smtp),
    // handleAuthRequest adds per-address limits on every sign-in, sign-up and email request.
    sharedBucketCeilings: true,
  });
  servicePool = pool;
  return service;
}

/** Internal shared pool for the server-side account service; never a new connection per request. */
export function getAuthDatabasePool(): Pool | null {
  return getAuthService() ? (servicePool ?? null) : null;
}
