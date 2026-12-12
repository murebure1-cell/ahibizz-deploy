import type { SafeAccountProfile } from "../server/auth/accounts";

/** The filters of "Članovi"; the three approval states stay for the inspectors' search. */
export type AdminAccountApproval =
  | "all"
  | "unverified"
  | "active"
  | "pending"
  | "approved"
  | "suspended";
const filterValues: readonly AdminAccountApproval[] = [
  "all",
  "unverified",
  "active",
  "pending",
  "approved",
  "suspended",
];
export type AdminAccountQuery = { approval: AdminAccountApproval; page: number; q: string };
export type AdminAccountCounts = Record<
  "all" | "unverified" | "active" | "pending" | "suspended",
  number
>;
export type AdminAccountDetail = { createdAt: string; businesses: number; package: string };
export type AdminAccountPage = {
  accounts: SafeAccountProfile[];
  approval: AdminAccountApproval;
  page: number;
  hasMore: boolean;
  limit: 30;
  counts: AdminAccountCounts;
  details: Record<string, AdminAccountDetail>;
  /** Rows left out because they did not read as a safe account; the rest of the page stands. */
  skipped: number;
};
/** Whether an account belongs in the list a filter asked for. */
export function accountMatchesFilter(
  account: SafeAccountProfile,
  filter: AdminAccountApproval,
): boolean {
  if (filter === "all") return true;
  if (filter === "unverified") return !account.emailVerified;
  if (filter === "active") return account.approval === "approved" && account.emailVerified;
  return account.approval === filter;
}

function invalid(): never {
  throw new Error("invalid_admin_account_response");
}
function record(value: unknown, fields: readonly string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !fields.includes(key)) ||
    fields.some((key) => !Object.hasOwn(value, key))
  )
    invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown, maximum: number): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximum &&
    !/\p{Cc}/u.test(value)
  );
}

/** Parse only documented account fields; never carry response extras into component state. */
export function readSafeAccountProfile(value: unknown): SafeAccountProfile {
  const row = record(value, [
    "id",
    "name",
    "email",
    "emailVerified",
    "role",
    "approval",
    "locale",
    "appearance",
  ]);
  if (
    typeof row.id !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(row.id) ||
    !text(row.name, 1000) ||
    !text(row.email, 254) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(row.email) ||
    typeof row.emailVerified !== "boolean" ||
    (row.role !== "member" && row.role !== "owner") ||
    (row.approval !== "pending" && row.approval !== "approved" && row.approval !== "suspended") ||
    (row.locale !== "bs" &&
      row.locale !== "en" &&
      row.locale !== "de" &&
      row.locale !== "ar" &&
      row.locale !== "tr") ||
    (row.appearance !== "system" && row.appearance !== "light" && row.appearance !== "dark")
  )
    invalid();
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: row.emailVerified,
    role: row.role,
    approval: row.approval,
    locale: row.locale,
    appearance: row.appearance,
  };
}

export function adminAccountQuery(
  approval: AdminAccountApproval,
  page: number,
  search = "",
): AdminAccountQuery {
  const q = search.trim();
  if (
    !filterValues.includes(approval) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1000 ||
    q.length > 80 ||
    /\p{Cc}/u.test(q)
  )
    throw new Error("invalid_admin_account_query");
  return { approval, page, q };
}

export function adminAccountPath(query: AdminAccountQuery): string {
  const value = adminAccountQuery(query.approval, query.page, query.q);
  const params = new URLSearchParams({ approval: value.approval, page: String(value.page) });
  if (value.q) params.set("q", value.q);
  return `/api/admin/accounts?${params}`;
}

export function readAdminAccountPage(value: unknown, query: AdminAccountQuery): AdminAccountPage {
  const row = record(value, [
    "accounts",
    "approval",
    "page",
    "hasMore",
    "limit",
    "counts",
    "details",
  ]);
  if (
    row.approval !== query.approval ||
    row.page !== query.page ||
    row.limit !== 30 ||
    typeof row.hasMore !== "boolean" ||
    !Array.isArray(row.accounts) ||
    row.accounts.length > 30
  )
    invalid();
  // One row that does not read as a safe account of this filter is left out on its own: the
  // rest of the page is still shown, and nothing of the bad row reaches the screen.
  const accounts: SafeAccountProfile[] = [];
  let skipped = 0;
  for (const value of row.accounts) {
    let account: SafeAccountProfile;
    try {
      account = readSafeAccountProfile(value);
    } catch {
      skipped++;
      continue;
    }
    if (
      !accountMatchesFilter(account, query.approval) ||
      accounts.some((item) => item.id === account.id)
    ) {
      skipped++;
      continue;
    }
    accounts.push(account);
  }
  const countRow = record(row.counts, ["all", "unverified", "active", "pending", "suspended"]);
  const counts = {} as AdminAccountCounts;
  for (const key of ["all", "unverified", "active", "pending", "suspended"] as const) {
    const n = countRow[key];
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) invalid();
    counts[key] = n;
  }
  if (!row.details || typeof row.details !== "object" || Array.isArray(row.details)) invalid();
  const detailRow = row.details as Record<string, unknown>;
  // Only the details of the accounts shown are read; a missing or odd one is simply not shown.
  const details: Record<string, AdminAccountDetail> = {};
  for (const account of accounts) {
    if (!Object.hasOwn(detailRow, account.id)) continue;
    const item = detailRow[account.id] as Record<string, unknown> | null;
    if (
      !item ||
      typeof item !== "object" ||
      Object.keys(item).some((key) => !["createdAt", "businesses", "package"].includes(key)) ||
      typeof item.createdAt !== "string" ||
      Number.isNaN(Date.parse(item.createdAt)) ||
      typeof item.businesses !== "number" ||
      !Number.isSafeInteger(item.businesses) ||
      item.businesses < 0 ||
      (item.package !== "basic" && item.package !== "startup" && item.package !== "business")
    )
      continue;
    details[account.id] = {
      createdAt: item.createdAt,
      businesses: item.businesses,
      package: item.package,
    };
  }
  return {
    accounts,
    approval: query.approval,
    page: query.page,
    hasMore: row.hasMore,
    limit: 30,
    counts,
    details,
    skipped,
  };
}

/** The administration's mail to one person: a new confirmation link or a password link. */
export function readAdminAccountMail(value: unknown, sent: "verification" | "password"): void {
  const row = record(value, ["sent"]);
  if (row.sent !== sent) invalid();
}

export function readAdminAccountDecision(
  value: unknown,
  targetId: string,
  approval: "approved" | "suspended",
): SafeAccountProfile {
  const row = record(value, ["account"]);
  const result = readSafeAccountProfile(row.account);
  if (result.id !== targetId || result.role !== "member" || result.approval !== approval) invalid();
  return result;
}
