type Env = Readonly<Record<string, string | undefined>>;
export type ProbaRefusal =
  | "off"
  | "live_address"
  | "address_missing"
  | "password_missing"
  | "password_length"
  | "foreign_accounts"
  | "foreign_database"
  | "database_missing";
export const probaLiveHosts: readonly string[];
export const probaMailDomain: "proba.test";
export const probaPasswordMin: 12;
export const probaPasswordMax: 128;
export function probaOnLiveAddress(env?: Env): boolean;
export function probaMode(env?: Env): boolean;
export const probaMailKeys: readonly [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_FROM",
];
export const probaNoMailHost: "mail.proba.invalid";
export function probaWithoutMail(env?: Env): boolean;
export function probaAddress(email: unknown): boolean;
export function probaSeedRefusal(env?: Env): ProbaRefusal | null;
export const probaRefusalText: Readonly<Record<ProbaRefusal, string>>;
