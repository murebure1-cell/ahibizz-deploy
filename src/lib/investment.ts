import { msg } from "./i18n/translate";

/**
 * AHI Investment, first phase only (the owner's decision of 2026-11-29): a public page and an
 * investor's application that the administration reads by hand. Nothing here takes money, makes
 * a contract, accepts a business plan or a document, or sends an e-mail. No package or
 * membership gives a right to investment, profit or financing, and nothing is said of returns.
 */
export const investmentPaths = {
  /** The public page, in the landing family. Closed in the Play edition (next.config.ts). */
  page: "/investment",
  /** The form on that page. */
  apply: "/investment#prijava",
  /** The app's own screen, reached from the menu. Closed in the Play edition too. */
  screen: "/ahi-investment",
  /** Where the form is sent. */
  api: "/api/investment/applications",
  /** The administration's list. */
  admin: "/administracija/investitori",
} as const;

/** The parts of the public page its own buttons jump to. */
export const investmentSections = { models: "modeli", apply: "prijava" } as const;

/** The seven models, by the names and the one line each the owner gave. */
export const investmentModels = [
  { id: "mudaraba", name: msg("Mudaraba"), text: msg("Finansiranje poduzetnika bez kapitala") },
  { id: "musaraka", name: msg("Mušaraka"), text: msg("Zajedničko pokretanje biznisa") },
  {
    id: "musaraka_mutenakisa",
    name: msg("Mušaraka mutenakisa"),
    text: msg("Privremeno investicijsko partnerstvo"),
  },
  { id: "murabaha", name: msg("Murabaha"), text: msg("Finansiranje nabavke opreme i robe") },
  { id: "idzara", name: msg("Idžara"), text: msg("Iznajmljivanje opreme i vozila") },
  { id: "kard_hasen", name: msg("Kard hasen"), text: msg("Beskamatna pomoć poduzetnicima") },
  { id: "istisna", name: msg("Istisna"), text: msg("Finansiranje proizvodnje i izgradnje") },
] as const;

export type InvestmentModelId = (typeof investmentModels)[number]["id"];

/** The rough amount an investor names. It is a statement of interest, never a payment. */
export const investmentAmounts = [
  { id: "up_to_10k", label: msg("Do 10.000 KM") },
  { id: "10k_to_50k", label: msg("10.000 – 50.000 KM") },
  { id: "over_50k", label: msg("Više od 50.000 KM") },
  { id: "undecided", label: msg("Još ne znam") },
] as const;

export type InvestmentAmountId = (typeof investmentAmounts)[number]["id"];

/** Where an application stands for the administration. A new one is "new". */
export const investorStatuses = [
  { id: "new", label: msg("Nova") },
  { id: "contacted", label: msg("Kontaktirana") },
  { id: "accepted", label: msg("Prihvaćena") },
  { id: "declined", label: msg("Odbijena") },
] as const;

export type InvestorStatus = (typeof investorStatuses)[number]["id"];

/** The mark a state gets at the end of a row (ui/Rows): waiting, done or neither. */
export const investorStatusPill: Record<InvestorStatus, "ok" | "wait" | "off"> = {
  new: "wait",
  contacted: "off",
  accepted: "ok",
  declined: "off",
};

export function investorStatus(value: unknown): InvestorStatus | null {
  return investorStatuses.find((status) => status.id === value)?.id ?? null;
}
export function investorStatusLabel(status: InvestorStatus): string {
  return investorStatuses.find((item) => item.id === status)?.label ?? status;
}
export function investmentModelName(id: string): string {
  return investmentModels.find((model) => model.id === id)?.name ?? id;
}
export function investmentAmountLabel(id: string): string {
  return investmentAmounts.find((amount) => amount.id === id)?.label ?? id;
}

/** The longest each answer may be; the table carries the same bounds (migration 0067). */
export const investorLimits = { name: 80, email: 254, phone: 30, town: 80, note: 1000 } as const;

export type InvestorApplicationInput = {
  name: string;
  email: string;
  phone: string;
  town: string;
  amount: InvestmentAmountId;
  models: InvestmentModelId[];
};

export const investorFields = ["name", "email", "phone", "town", "amount", "models", "consent"];
export type InvestorField = "name" | "email" | "phone" | "town" | "amount" | "models" | "consent";

/** What the form says under a field that was refused. */
export const investorFieldErrors: Record<InvestorField, string> = {
  name: msg("Upiši ime i prezime."),
  email: msg("Upiši ispravnu email adresu."),
  phone: msg("Upiši broj telefona s pozivnim brojem."),
  town: msg("Upiši grad."),
  amount: msg("Izaberi okvirni iznos."),
  models: msg("Izaberi barem jedan model."),
  consent: msg("Za slanje prijave treba tvoja saglasnost."),
};

// No control characters, no line breaks, none of the invisible marks that reorder text and no
// half of a character (a surrogate that stands alone).
const invisible: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x2069],
  [0xd800, 0xdfff],
  [0xfeff, 0xfeff],
];
function unsafe(text: string): boolean {
  for (const letter of text) {
    const code = letter.codePointAt(0) ?? 0;
    if (invisible.some(([from, to]) => code >= from && code <= to)) return true;
  }
  return false;
}
const address = /^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\.]{2,}$/;
// An address is written in plain ASCII, so its lower case and its length are the same here and
// in the table, whatever the database's own rules for letters are.
const plain = /^[!-~]+$/;

/**
 * The length is counted in characters, as the table counts it (char_length), not in UTF-16
 * units: an answer that passes here must never fail the table's own check.
 */
function line(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string" || unsafe(value)) return null;
  const text = value.trim().replace(/ {2,}/g, " ");
  const length = [...text].length;
  return length >= min && length <= max ? text : null;
}

/** An e-mail address as an application or the administration's search writes it, or null. */
export function investorEmail(value: unknown): string | null {
  const email = line(value, 6, investorLimits.email)?.toLowerCase() ?? null;
  return email && plain.test(email) && address.test(email) && !email.includes("..") ? email : null;
}

/**
 * Reads what the form sent. Every field is checked here, on the server too, whatever the browser
 * allowed: the answer is either the application, cleaned, or the fields that were refused. The
 * e-mail address is kept in lower case, which is how a later one is matched against it.
 */
export function readInvestorApplication(
  payload: unknown,
): { ok: true; value: InvestorApplicationInput } | { ok: false; fields: InvestorField[] } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    return { ok: false, fields: [...investorFields] as InvestorField[] };
  const body = payload as Record<string, unknown>;
  const fields: InvestorField[] = [];
  const name = line(body.name, 2, investorLimits.name);
  if (!name) fields.push("name");
  const email = investorEmail(body.email);
  if (!email) fields.push("email");
  const phone = line(body.phone, 6, investorLimits.phone);
  if (!phone || !/^\+?[0-9 ()/.-]+$/.test(phone) || phone.replace(/\D/g, "").length < 6)
    fields.push("phone");
  const town = line(body.town, 2, investorLimits.town);
  if (!town) fields.push("town");
  const amount = investmentAmounts.find((item) => item.id === body.amount)?.id;
  if (!amount) fields.push("amount");
  const chosen = Array.isArray(body.models) ? body.models : null;
  const models = investmentModels
    .map((model) => model.id)
    .filter((id) => chosen?.includes(id) === true);
  if (
    !chosen ||
    chosen.length === 0 ||
    chosen.length > investmentModels.length ||
    models.length !== chosen.length
  )
    fields.push("models");
  if (body.consent !== true) fields.push("consent");
  if (fields.length || !name || !email || !phone || !town || !amount) return { ok: false, fields };
  return { ok: true, value: { name, email, phone, town, amount, models } };
}

/** One application as the administration reads it. */
export type InvestorApplication = InvestorApplicationInput & {
  id: string;
  createdAt: string;
  consentAt: string;
  status: InvestorStatus;
  note: string;
  updatedAt: string | null;
  /** The name of the administrator who last changed it; null when nobody has. */
  updatedBy: string | null;
};

/** How many applications stand in each state. */
export type InvestorCounts = Record<InvestorStatus, number>;

/** The administration's address for a state and a page of its list. */
export function investorListPath(status: InvestorStatus, page = 1): string {
  const query = new URLSearchParams();
  if (status !== "new") query.set("stanje", status);
  if (page > 1) query.set("strana", String(page));
  const text = query.toString();
  return text ? `${investmentPaths.admin}?${text}` : investmentPaths.admin;
}
export function investorDetailPath(id: string): string {
  return `${investmentPaths.admin}/${id}`;
}

/**
 * What the public page says, as drawn on "Web AHI" (the part "investment") and approved on
 * 2026-11-29. The third step says it opens later: business plans are not taken yet.
 */
export const investmentPage = {
  eyebrow: msg("Prijave investitora su otvorene"),
  title: msg("AHI Investment"),
  lead: msg(
    "Investitori razmatraju biznis planove članova AhiBizza i biraju jedan od sedam modela finansiranja. Prvi korak je prijava investitora.",
  ),
  applyLabel: msg("Prijavi se kao investitor"),
  modelsLabel: msg("Pogledaj modele"),
  stepsEyebrow: msg("Kako ide"),
  stepsTitle: msg("Tri koraka, bez novca kroz aplikaciju."),
  steps: [
    {
      title: msg("Prijaviš se"),
      text: msg("Ostaviš kontakt, okvirni iznos i modele koji te zanimaju."),
    },
    {
      title: msg("Pregledamo prijavu"),
      text: msg("Svaku prijavu pregleda administracija, ručno. Javljamo ti se emailom."),
    },
    {
      title: msg("Dobijaš biznis planove"),
      text: msg(
        "Članovi AhiBizza šalju planove, a ti biraš šta ćeš razmotriti. Ovaj korak otvaramo naknadno.",
      ),
    },
  ],
  modelsEyebrow: msg("Modeli"),
  modelsTitle: msg("Sedam modela finansiranja"),
  modelsLead: msg("Investitor i poduzetnik biraju model koji odgovara djelatnosti."),
  // Not the bare "Prijava": that text is the sign-in's and is translated as "Sign in".
  formEyebrow: msg("Prijava investitora"),
  /** Stands beside the form and under the button of the app's screen, word for word. */
  notice: msg("Prijava nije ugovor ni obaveza ulaganja. Kroz AhiBizz se ne uplaćuje novac."),
  sent: msg("Prijava je poslana."),
  sentText: msg("Javljamo ti se emailom."),
  /** Said when the day's bound for everyone together is reached. */
  full: msg("Danas smo primili previše prijava. Pokušaj sutra."),
} as const;

/** The app's own screen, as drawn on the phone board. */
export const investmentScreen = {
  lead: msg(
    "Investitori razmatraju biznis planove članova AhiBizza i biraju jedan od sedam modela finansiranja.",
  ),
  later: msg("Slanje biznis planova otvaramo naknadno. Svaku prijavu pregleda administracija."),
} as const;
