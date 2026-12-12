// The trial app ("proba", docs/handover/PROBA.md): a second, separate AhiBizz with invented data
// that the owner walks through before a release. It is switched on only by AHIBIZZ_PROBA=1 on the
// server; without it nothing here applies and the app behaves as it always has.

/** The addresses of the live app. The trial never runs there, whatever the settings say. */
export const probaLiveHosts = Object.freeze([
  "ahibizz.com",
  "www.ahibizz.com",
  "app.ahibizz.com",
  "ahibizz-deploy.octadeploy.com",
]);

/** Every seeded account lives on this reserved domain, which no mail server delivers to. */
export const probaMailDomain = "proba.test";

export const probaPasswordMin = 12;
export const probaPasswordMax = 128;

function hostOf(env) {
  try {
    return new URL(env.BETTER_AUTH_URL ?? "").hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
}

/** True when the app's own address (BETTER_AUTH_URL) is one of the live app's. */
export function probaOnLiveAddress(env = process.env) {
  const host = hostOf(env);
  return host !== null && probaLiveHosts.includes(host);
}

/**
 * Whether this server is the trial app: the setting is exactly "1" and the address is not the
 * live app's. A flag set by mistake on the live app therefore changes nothing there.
 */
export function probaMode(env = process.env) {
  return env.AHIBIZZ_PROBA === "1" && !probaOnLiveAddress(env);
}

/** The mail settings the trial app can do without (docs/handover/PROBA.md, part 2). */
export const probaMailKeys = Object.freeze([
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_FROM",
]);

/** The host that stands for "no mail" in the settings of a trial app without them; never dialled. */
export const probaNoMailHost = "mail.proba.invalid";

/**
 * True when the trial app has none of the mail settings: it then lets people sign in and sends
 * no mail at all. A half-filled set is a mistake and stays one, as on the live app.
 */
export function probaWithoutMail(env = process.env) {
  return probaMode(env) && probaMailKeys.every((key) => !env[key]?.trim());
}

/** True for an address of a seeded account. */
export function probaAddress(email) {
  return typeof email === "string" && email.toLowerCase().endsWith(`@${probaMailDomain}`);
}

/**
 * Why the seed may not run, or null when it may. The messages never carry a value of a setting.
 * `password` is read by the seed alone and is not kept anywhere else.
 */
export function probaSeedRefusal(env = process.env) {
  if (env.AHIBIZZ_PROBA !== "1") return "off";
  if (probaOnLiveAddress(env)) return "live_address";
  if (hostOf(env) === null) return "address_missing";
  const password = env.AHIBIZZ_PROBA_PASSWORD;
  if (typeof password !== "string" || password === "") return "password_missing";
  if (password.length < probaPasswordMin || password.length > probaPasswordMax)
    return "password_length";
  return null;
}

export const probaRefusalText = Object.freeze({
  off: "Proba is off (AHIBIZZ_PROBA is not 1); nothing was seeded.",
  live_address:
    "Proba seed refused: BETTER_AUTH_URL is an address of the live app. Nothing was seeded.",
  address_missing:
    "Proba seed refused: BETTER_AUTH_URL is missing or is not an address. Nothing was seeded.",
  password_missing:
    "Proba seed did not run: AHIBIZZ_PROBA_PASSWORD is not set. Enter it in the server settings and restart.",
  password_length:
    "Proba seed did not run: AHIBIZZ_PROBA_PASSWORD must have 12 to 128 characters. Change it in the server settings and restart.",
  foreign_accounts:
    "Proba seed refused: the database already holds accounts the seed did not make. Nothing was seeded; proba needs its own empty database.",
  foreign_database:
    "Proba refused to start: DATABASE_URL points to a database with accounts the seed did not make. Proba needs its own empty database; nothing was migrated or changed.",
  database_missing: "Proba seed did not run: DATABASE_URL is not set.",
});
