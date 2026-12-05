/**
 * The two e-mails the owner asked for on 2026-11-30, before the opening (migration 0069):
 * "AhiBizz je otvoren", sent by the administration with one action once the app is open, and
 * the note to the administration that accounts wait for approval. The rules of who gets what
 * stand here, apart from the database, so they can be read and checked on their own.
 */

/** What one account looks like to the opening mail; read from its own rows, never the browser. */
export type OpeningAccount = {
  role: string;
  founder: boolean;
  accountKind: string;
  erased: boolean;
  approval: string;
  emailVerified: boolean;
  /** The account's mark from the import of pre-registrations, if it has one. */
  imported: { created: boolean; notify: boolean } | null;
  /** A password is set (a credential with a password). */
  password: boolean;
  /** Google is linked: the person signs in with it and needs no password. */
  google: boolean;
};

/**
 * The three forms of the message:
 * - "sign-in": a confirmed address and a way in (a password or Google): the button "Prijavi se".
 * - "set-password": no way in yet (an account the import made, or one with no password and no
 *   Google): a real recovery link, "Postavi lozinku". For an account the import made, setting
 *   the password also confirms the address (onPasswordReset in auth/service.ts).
 * - "confirm": somebody registered with this address and never confirmed it. The address is
 *   not proven, so the message says no more than the confirmation after a registration does:
 *   no name, no business, and the confirmation link itself ("Potvrdi email").
 */
export type OpeningVariant = "sign-in" | "set-password" | "confirm";

/**
 * Who gets "AhiBizz je otvoren", and in which form; null for nobody. Everyone who asked for an
 * account, except:
 * - the administration (the administrator's role, the founder, the administration account);
 * - an erased or suspended account;
 * - an account the import made whose e-mail the file held back, while it has no sign-in method;
 * - an unconfirmed account that has no password and was not made by the import: nobody typed
 *   that address on the registration form (in practice an unconfirmed Google address).
 * Whether it was already sent is decided by the caller, from opening_mail.
 */
export function openingMailVariant(account: OpeningAccount): OpeningVariant | null {
  if (account.erased || account.approval === "suspended") return null;
  if (account.role !== "member" || account.founder || account.accountKind !== "personal")
    return null;
  const madeByImport = account.imported?.created === true;
  if (madeByImport && !account.imported?.notify && !account.password && !account.google)
    return null;
  if (!account.emailVerified) {
    if (madeByImport) return account.imported?.notify ? "set-password" : null;
    return account.password ? "confirm" : null;
  }
  return account.password || account.google ? "sign-in" : "set-password";
}

/** How many accounts the page shows in each group. "pending" counts across the three forms. */
export type OpeningMailGroups = {
  signIn: number;
  setPassword: number;
  confirm: number;
  /** Of all the above, those still waiting for the administration's approval. */
  pending: number;
};

export function emptyOpeningGroups(): OpeningMailGroups {
  return { signIn: 0, setPassword: 0, confirm: 0, pending: 0 };
}

export function countOpeningGroups(
  accounts: Iterable<{ variant: OpeningVariant; approval: string }>,
): OpeningMailGroups {
  const groups = emptyOpeningGroups();
  for (const account of accounts) {
    if (account.variant === "sign-in") groups.signIn++;
    else if (account.variant === "set-password") groups.setPassword++;
    else groups.confirm++;
    if (account.approval === "pending") groups.pending++;
  }
  return groups;
}

/** What the administration's page shows before and after a press. */
export type OpeningMailStatus = {
  /** Whether the app is still closed for the public; then nothing is sent. */
  closed: boolean;
  /** People the message would go to now. */
  waiting: number;
  groups: OpeningMailGroups;
  sent: number;
};
export type OpeningMailSending = OpeningMailStatus & {
  /** How many went out in this press. */
  delivered: number;
  /** Whom it went to in this press, by name; shown to the administrator, never logged. */
  sentTo: string[];
  /** Whom it could not be sent to in this press. */
  failed: { name: string; email: string }[];
  /** How many of the waiting can be tried right now; the rest failed a moment ago. */
  ready: number;
};

/** One press sends at most this many; the page asks again while more wait. */
export const openingMailBatch = 10;
/** A failed message is not tried again sooner than this. */
export const openingMailRestMinutes = 2;
/**
 * How long the links in the message stay valid, in seconds: the sign-in library's own lifetime
 * of a recovery link and of a confirmation link (auth/service.ts). The message says it in hours.
 */
export const openingLinkSeconds = 3600;

/** At most one message to one administration account in this many minutes. */
export const approvalReviewSpacingMinutes = 10;
/** A message names at most this many accounts; the rest follow in the next one. */
export const approvalReviewNames = 20;
/**
 * How long a claim, or a failed attempt, keeps the next message off one administration account:
 * never less than the ten minutes between messages (so a message sent but not yet recorded is not
 * followed by another sooner), doubled with each failure, up to an hour.
 */
export function approvalReviewRestMinutes(failures: number): number {
  return Math.max(
    approvalReviewSpacingMinutes,
    Math.min(60, 2 ** Math.max(0, Math.min(6, failures))),
  );
}

/**
 * Whether an administration account may get the next message at `now`: never sooner than ten
 * minutes after the last one, and never while a failed attempt rests. The database checks the
 * same when it claims the account, so two instances cannot both send.
 */
export function approvalReviewDue(
  state: { lastSentAt: number | null; attemptAt: number | null; failures: number } | null,
  now: number,
): boolean {
  if (!state) return true;
  if (state.lastSentAt !== null && now - state.lastSentAt < approvalReviewSpacingMinutes * 60_000)
    return false;
  return (
    state.attemptAt === null ||
    now - state.attemptAt >= approvalReviewRestMinutes(state.failures) * 60_000
  );
}
