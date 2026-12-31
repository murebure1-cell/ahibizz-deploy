import type { BusinessStanding } from "./admin-businesses";
import type { AdminReminder } from "./admin-home";
import type { PackageId } from "./packages";

/** "Kartica člana": what the administration knows and wrote about one member, on one page. */
export type MemberEventKind =
  | "note"
  | "held"
  | "payment"
  | "business"
  | "question"
  | "report"
  | "account";
/** The parts of "Historija"; what is in none of them stands only in the first. */
export const memberHistoryParts = {
  all: { label: "Sve", kinds: null },
  notes: { label: "Bilješke", kinds: ["note"] },
  payments: { label: "Uplate", kinds: ["held", "payment"] },
  reports: { label: "Prijave", kinds: ["question", "report"] },
} as const satisfies Record<string, { label: string; kinds: readonly MemberEventKind[] | null }>;
export type MemberHistoryPart = keyof typeof memberHistoryParts;

export type MemberEvent = {
  id: string;
  kind: MemberEventKind;
  title: string;
  detail: string;
  at: string;
  /** Where it is decided or read whole. */
  href?: string;
};
export type MemberCard = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  /** The administration's own accounts are shown, but nothing is decided about them here. */
  administration: boolean;
  approval: "pending" | "approved" | "suspended";
  city: string | null;
  phone: string | null;
  joined: string;
  number: string;
  membership: PackageId | null;
  paidThrough: string | null;
  freeUntil: string | null;
  /** Null while credits are not sold; the founder spends without a limit. */
  credits: number | "unlimited" | null;
  /** What of "Pomoć udruženja" is still to come back, in feninga; null when none was given. */
  aidLeft: number | null;
  lastSeen: string | null;
  devices: string[];
  warnings: number;
  reviews: { count: number; sum: number };
  businesses: (Pick<BusinessStanding, "label" | "tone"> & {
    id: string;
    title: string;
    /** Published: a message to the member goes into the conversation with it. */
    published: boolean;
  })[];
  reminders: Pick<AdminReminder, "id" | "body" | "on">[];
  events: MemberEvent[];
};

/** The longest note (0134). */
export const memberNoteLimit = 2000;
