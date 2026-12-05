import { categorySlug } from "../components/admin/responses";
import type { DirectoryCategory } from "../server/directory/types";
import { businessInput, completeFields, text, uuid } from "../server/directory/validation";
import { type BusinessGap, missingBusinessParts } from "./business-completeness";
import {
  type ImportLogo,
  type ImportPublicFields,
  imageMagic,
  importLimits,
  importName,
  sha256,
} from "./business-import";

/**
 * The import of pre-registrations (the owner's decisions of 2026-11-29 and 2026-12-03): people
 * who signed up through the earlier form get an approved account and their business, published
 * for the administration's eyes only until the app opens.
 * This file holds what needs no database: the shape of the prepared file, the check of every
 * field with the app's own rules, and the plan of what a run would create. The server does the
 * rest (src/server/preregistration/service.ts).
 *
 * The file, agreed with whoever prepares it: one JSON document, UTF-8, at most 12 MB.
 *
 *   { "format": "ahibizz-preregistration-import", "version": 1, "records": [ {
 *       "sourceId": "<id of the earlier registration, a uuid>",
 *       "owner": { "name": "<first and last name>", "email": "<lower-case address>" },
 *       "business": { "title", "description", "contactEmail", "contactPhone", "websiteUrl",
 *                     "addressLine", "city", "countryCode", "latitude", "longitude" },
 *       "category": { "name": "<category>", "subcategory": "<subcategory or null>" },
 *       "logo": null | { "contentType": "image/jpeg|image/png|image/webp", "base64", "sha256" },
 *       "notify": true | false
 *   } ] }
 *
 * One to fifty records. A person with two businesses stands in two records with the same owner;
 * both go to the one account. "notify": false holds the e-mail back for that person.
 * No consent, declaration or any other answer of the earlier form belongs in the file, and a
 * field that is not named here refuses the whole file.
 */
export const preregistrationFormat = "ahibizz-preregistration-import";
export const preregistrationVersion = 1;
export const preregistrationLimits = { file: importLimits.file, records: importLimits.rows };

const businessKeys = [
  "title",
  "description",
  "contactEmail",
  "contactPhone",
  "websiteUrl",
  "addressLine",
  "city",
  "countryCode",
  "latitude",
  "longitude",
] as const;
const recordKeys = ["sourceId", "owner", "business", "category", "logo", "notify"] as const;
const placeholder = "11111111-1111-4111-8111-111111111111";

export type PreregistrationRecord = {
  sourceId: string;
  owner: { name: string; email: string };
  business: ImportPublicFields;
  category: { name: string; subcategory: string | null };
  logo: ImportLogo | null;
  notify: boolean;
};
export type PreregistrationFile = { records: PreregistrationRecord[] };

/** Why a file is refused. `record` counts from 1; null is the file as a whole. */
export type FileProblemCode =
  | "FILE_TOO_LARGE"
  | "INVALID_FILE"
  | "INVALID_RECORD"
  | "INVALID_FIELD"
  | "INVALID_LOGO"
  | "DUPLICATE_SOURCE"
  | "OWNER_MISMATCH"
  | "DUPLICATE_BUSINESS";
/** Why the state of the database refuses a file that is itself in order. */
export type PlanProblemCode =
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_NOT_PERSONAL"
  | "ACCOUNT_UNCONFIRMED"
  | "SOURCE_OTHER_ACCOUNT"
  | "CATEGORY_CONFLICT"
  | "LOGO_UNREADABLE";
export type PreregistrationProblem = {
  record: number | null;
  /** The field at fault, as it is written in the file ("business.contactPhone"). */
  field: string | null;
  code: FileProblemCode | PlanProblemCode;
};
export type PreregistrationRead =
  | { ok: true; file: PreregistrationFile }
  | { ok: false; problems: PreregistrationProblem[] };

function plain(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
/** The keys of `value` that are not expected and the expected ones that are missing. */
function wrongKeys(value: Record<string, unknown>, keys: readonly string[]): string[] {
  return [
    ...Object.keys(value).filter((key) => !keys.includes(key)),
    ...keys.filter((key) => !Object.hasOwn(value, key)),
  ];
}
function attempt<T>(read: () => T): { value: T } | null {
  try {
    return { value: read() };
  } catch {
    return null;
  }
}

/** The owner's address: as an account keeps it, already in lower case and without spaces. */
export function preregistrationEmail(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length < 6 ||
    value.length > 254 ||
    value !== value.trim().toLowerCase() ||
    !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value) ||
    [...value].some((letter) => {
      const code = letter.charCodeAt(0);
      return code < 33 || code === 127;
    })
  )
    return null;
  return value;
}

async function readLogo(value: unknown, used: { bytes: number }): Promise<ImportLogo | null> {
  if (
    !plain(value) ||
    wrongKeys(value, ["contentType", "base64", "sha256"]).length ||
    typeof value.contentType !== "string" ||
    !["image/jpeg", "image/png", "image/webp"].includes(value.contentType) ||
    typeof value.base64 !== "string" ||
    !value.base64.length ||
    value.base64.length > Math.ceil(importLimits.image / 3) * 4 ||
    value.base64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(value.base64) ||
    typeof value.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(value.sha256)
  )
    return null;
  const binary = atob(value.base64);
  if (btoa(binary) !== value.base64) return null;
  const bytes = Uint8Array.from(binary, (letter) => letter.charCodeAt(0));
  used.bytes += bytes.length;
  if (
    !bytes.length ||
    bytes.length > importLimits.image ||
    used.bytes > importLimits.images ||
    !imageMagic(bytes, value.contentType) ||
    (await sha256(bytes)) !== value.sha256
  )
    return null;
  return { contentType: value.contentType, bytes, sha256: value.sha256 };
}

/**
 * Reads a prepared file and checks all of it. The answer is either every record, ready to
 * import, or every problem found, each with the number of its record: a file with one wrong
 * field is refused whole, and the list says what to correct.
 */
export async function readPreregistrationFile(raw: Uint8Array): Promise<PreregistrationRead> {
  const whole = (code: FileProblemCode): PreregistrationRead => ({
    ok: false,
    problems: [{ record: null, field: null, code }],
  });
  if (!(raw instanceof Uint8Array) || !raw.length) return whole("INVALID_FILE");
  if (raw.length > preregistrationLimits.file) return whole("FILE_TOO_LARGE");
  const parsed = attempt(
    () => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)) as unknown,
  );
  const input = parsed?.value;
  if (
    !plain(input) ||
    wrongKeys(input, ["format", "version", "records"]).length ||
    input.format !== preregistrationFormat ||
    input.version !== preregistrationVersion ||
    !Array.isArray(input.records) ||
    input.records.length < 1 ||
    input.records.length > preregistrationLimits.records
  )
    return whole("INVALID_FILE");

  const problems: PreregistrationProblem[] = [];
  const records: PreregistrationRecord[] = [];
  const numbers = new Map<PreregistrationRecord, number>();
  const images = { bytes: 0 };
  for (const [index, entry] of input.records.entries()) {
    const record = index + 1;
    const before = problems.length;
    const bad = (field: string, code: FileProblemCode = "INVALID_FIELD") =>
      problems.push({ record, field, code });
    if (!plain(entry)) {
      problems.push({ record, field: null, code: "INVALID_RECORD" });
      continue;
    }
    for (const key of wrongKeys(entry, recordKeys)) bad(key, "INVALID_RECORD");
    if (problems.length > before) continue;

    const sourceId = attempt(() => uuid(entry.sourceId))?.value ?? null;
    if (!sourceId) bad("sourceId");

    let name: string | null = null;
    let email: string | null = null;
    if (!plain(entry.owner) || wrongKeys(entry.owner, ["name", "email"]).length) bad("owner");
    else {
      const owner = entry.owner;
      // The rule a person's own name follows in the account, with the directory's check of
      // characters that would turn the text around.
      name = attempt(() => text(owner.name, 100))?.value ?? null;
      if (!name) bad("owner.name");
      email = preregistrationEmail(owner.email);
      if (!email) bad("owner.email");
    }

    let business: ImportPublicFields | null = null;
    if (!plain(entry.business)) bad("business");
    else {
      const source = entry.business;
      const wrong = wrongKeys(source, businessKeys);
      for (const key of wrong) bad(`business.${key}`, "INVALID_RECORD");
      if (!wrong.length) {
        const fields: Record<string, unknown> = {};
        for (const key of businessKeys) {
          // Each field alone through the directory's own check, so every wrong one is named.
          const checked = attempt(
            () =>
              businessInput(
                {
                  title: key === "title" ? source.title : "x",
                  categoryId: placeholder,
                  ...(key === "title" ? {} : { [key]: source[key] }),
                },
                true,
              )[key],
          );
          if (checked) fields[key] = checked.value;
          else bad(`business.${key}`);
        }
        if (problems.length === before || !problems.slice(before).some(onBusiness)) {
          const complete = attempt(() =>
            completeFields({
              ...(fields as ImportPublicFields),
              categoryId: placeholder,
              subcategoryId: null,
            }),
          );
          if (complete) business = fields as ImportPublicFields;
          else bad("business.latitude");
        }
      }
    }

    let category: PreregistrationRecord["category"] | null = null;
    if (!plain(entry.category) || wrongKeys(entry.category, ["name", "subcategory"]).length)
      bad("category");
    else {
      const source = entry.category;
      const root = attempt(() => text(source.name, 80))?.value ?? null;
      const sub = attempt(() => text(source.subcategory, 80, true));
      if (!root) bad("category.name");
      if (!sub) bad("category.subcategory");
      else if (root && sub.value && importName(root) === importName(sub.value))
        bad("category.subcategory");
      else if (root) category = { name: root, subcategory: sub.value };
    }

    let logo: ImportLogo | null = null;
    if (entry.logo !== null) {
      logo = await readLogo(entry.logo, images);
      if (!logo) bad("logo", "INVALID_LOGO");
    }
    if (typeof entry.notify !== "boolean") bad("notify");

    if (problems.length === before && sourceId && name && email && business && category) {
      const value: PreregistrationRecord = {
        sourceId,
        owner: { name, email },
        business,
        category,
        logo,
        notify: entry.notify === true,
      };
      records.push(value);
      numbers.set(value, record);
    }
  }

  // What only the records together can show. Counted on the records that are in order alone,
  // so a wrong record is reported once, for its own fault.
  const sources = new Set<string>();
  const owners = new Map<string, PreregistrationRecord>();
  const titles = new Set<string>();
  for (const record of records) {
    const number = numbers.get(record) ?? null;
    if (sources.has(record.sourceId))
      problems.push({ record: number, field: "sourceId", code: "DUPLICATE_SOURCE" });
    sources.add(record.sourceId);
    const first = owners.get(record.owner.email);
    if (first && (first.owner.name !== record.owner.name || first.notify !== record.notify))
      problems.push({ record: number, field: "owner", code: "OWNER_MISMATCH" });
    if (!first) owners.set(record.owner.email, record);
    const title = `${record.owner.email}\n${importName(record.business.title)}`;
    if (titles.has(title))
      problems.push({ record: number, field: "business.title", code: "DUPLICATE_BUSINESS" });
    titles.add(title);
  }
  if (problems.length)
    return {
      ok: false,
      problems: problems.sort((a, b) => (a.record ?? 0) - (b.record ?? 0)),
    };
  return { ok: true, file: { records } };
}
function onBusiness(problem: PreregistrationProblem) {
  return problem.field?.startsWith("business.") === true;
}

/** What a category needs: it is there, it is to be created, or its name cannot be settled. */
export type CategoryStep =
  | { kind: "found"; category: DirectoryCategory }
  | { kind: "create"; name: string; slug: string; parentId: string | null }
  | { kind: "conflict" };

/**
 * Finds a category by name under its parent, the way the earlier import of businesses does: the
 * name is compared without regard to case and spacing, a missing one is created with the same
 * derived address name, and two that match or an address name already taken stop the import.
 * A subcategory found by its address name may sit under another main category since 0076.
 */
export function categoryStep(
  categories: readonly DirectoryCategory[],
  name: string,
  parent: DirectoryCategory | null,
): CategoryStep {
  const parentId = parent?.id ?? null;
  const matches = categories.filter(
    (item) => item.parentId === parentId && importName(item.name) === importName(name),
  );
  if (matches.length > 1) return { kind: "conflict" };
  if (matches[0]) return { kind: "found", category: matches[0] };
  const slug = categorySlug(name, parent?.slug);
  // A subcategory moved under another main category keeps its address name (0076), so the
  // business goes to it there; its main category is then that subcategory's own.
  const moved = parent ? categories.find((item) => item.slug === slug && item.parentId) : null;
  if (moved) return { kind: "found", category: moved };
  if (categories.some((item) => item.slug === slug)) return { kind: "conflict" };
  return { kind: "create", name, slug, parentId };
}

/** What the database holds that decides a run, read in one look. */
export type PreregistrationSnapshot = {
  /** Accounts that already use an address of the file. */
  accounts: {
    email: string;
    role: string;
    approval: string;
    /**
     * Whether the address is known to be the person's: it was confirmed, or the account is one
     * an earlier import made (nobody but the administration could have put it there). An
     * account somebody registered with the address and never confirmed is nobody's yet: the
     * import must not hand it a business.
     */
    confirmed: boolean;
    /** How many businesses the account's package allows; null when it has no limit. */
    businessLimit: number | null;
    /** The businesses it keeps, removed ones left out. */
    businesses: { title: string; archived: boolean }[];
  }[];
  /** Records of the file that an earlier run already brought in. */
  records: {
    sourceId: string;
    /** The address of the account it went to; null when that account was erased since. */
    email: string | null;
    notify: boolean;
    delivery: "waiting" | "sent" | "unconfirmed";
    /** What a run would still do for it (`earlierUpgrade`); absent when nothing. */
    upgrade?: Exclude<EarlierUpgrade, "none">;
  }[];
  categories: DirectoryCategory[];
};

/**
 * A record brought in before migration 0078 stands in the earlier model: the account waits for
 * approval and the business is a draft nobody sees. A later run brings it up to the current one.
 * "upgrade": the run approves the account if it waits and publishes the draft the import made.
 * "unpublishable": that draft is gone, removed, returned, held back, under review or no longer
 * the account's, so the record is left as it is and the line says so. "none": nothing to do.
 */
export type EarlierUpgrade = "none" | "upgrade" | "unpublishable";
export type EarlierFacts = {
  role: string;
  approval: string;
  /** Whether the import made the business (false: the account already kept one of that name). */
  businessCreated: boolean;
  /** Whether the import has published it (`preregistration_record.published`). */
  published: boolean;
  business: {
    status: string;
    removed: boolean;
    ownedByAccount: boolean;
    /** Held back by the administration: returned from review, or suspended (0071). */
    held: boolean;
  };
};
/** The one decision the dry run and the run both make about a record brought in earlier. */
export function earlierUpgrade(facts: EarlierFacts): EarlierUpgrade {
  if (facts.role !== "member" || facts.approval === "suspended") return "none";
  const { business } = facts;
  const live = !business.removed && business.ownedByAccount;
  // A business somebody has published since needs nothing more from the import.
  const settled = live && business.status === "published";
  if (facts.businessCreated && !facts.published && !settled)
    return live && business.status === "draft" && !business.held ? "upgrade" : "unpublishable";
  return facts.approval === "pending" ? "upgrade" : "none";
}

export type PlanLine = {
  /** The number of the record in the file, from 1. */
  number: number;
  sourceId: string;
  title: string;
  owner: string;
  /**
   * "create": a new account and its business. "attach": a business for an account that is
   * already there (or that an earlier record of this file makes). "already": brought in by an
   * earlier run, nothing is created. "erased": brought in earlier and erased on request since;
   * nothing is created. "upgraded": brought in by an earlier run in the earlier model (a waiting
   * account, a draft); this run approves the account and publishes the draft. "unpublishable":
   * such a record whose draft cannot be published any more; it is left as it is.
   */
  state: "create" | "attach" | "already" | "erased" | "upgraded" | "unpublishable";
  /** False when the account keeps a business of this name and none is created. */
  createsBusiness: boolean;
  /** Categories this record is the first to need, written "Category" or "Category / Sub". */
  newCategories: string[];
  logo: boolean;
  /**
   * The e-mail: "send" waits for the sending step, "hold" is held back, "sent" went out
   * earlier, "none" means the record was erased or its previous delivery was unconfirmed.
   */
  notice: "send" | "hold" | "sent" | "none";
  problems: PlanProblemCode[];
  /**
   * More businesses than the account's package allows (Basic keeps one). The import still
   * brings in and publishes every one of them; which stays, or whether the person gets a
   * larger package, is the owner's decision, so the dry run marks the line.
   */
  overPackage: boolean;
  /** The category the business goes to, as the e-mail names it: the subcategory when there is one. */
  category: string;
  city: string | null;
  /**
   * What the business would still lack, from the file alone (`missingBusinessParts`): the list
   * the e-mail carries. Empty for a line that creates no business. A file holds no cover and no
   * working hours, so those two are always here.
   */
  gaps: BusinessGap[];
};
export type PreregistrationPlan = {
  lines: PlanLine[];
  counts: {
    records: number;
    accounts: number;
    businesses: number;
    categories: number;
    already: number;
    /** Records of an earlier run that this run brings up to the current model. */
    upgraded: number;
    /** Records of an earlier run whose draft cannot be published; left as they are. */
    unpublishable: number;
    /** People the sending step would write to because of this file. */
    notify: number;
    held: number;
  };
  /** True when a problem stands in any line: nothing is written then. */
  blocked: boolean;
};

/** The limit of a new account: it holds Basic, which keeps one business. */
export const newAccountBusinessLimit = 1;

/**
 * What a run of the file would do against this state of the database. It writes nothing and
 * reads nothing: the dry run shows it, and the real run refuses to start while a line carries a
 * problem. The run decides again inside each record's own transaction, so a change in between
 * is never acted on from here.
 */
export function planPreregistrationImport(
  file: PreregistrationFile,
  snapshot: PreregistrationSnapshot,
  unreadableLogos: ReadonlySet<string> = new Set(),
): PreregistrationPlan & { categories: DirectoryCategory[] } {
  const categories = [...snapshot.categories];
  const accounts = new Map(
    snapshot.accounts.map((account) => [
      account.email.toLowerCase(),
      { ...account, businesses: [...account.businesses], made: false },
    ]),
  );
  const told = new Set<string>();
  const counts = {
    records: file.records.length,
    accounts: 0,
    businesses: 0,
    categories: 0,
    already: 0,
    upgraded: 0,
    unpublishable: 0,
    notify: 0,
    held: 0,
  };
  const lines = file.records.map((record, index): PlanLine => {
    const line: PlanLine = {
      number: index + 1,
      sourceId: record.sourceId,
      title: record.business.title,
      owner: record.owner.name,
      state: "create",
      createsBusiness: true,
      newCategories: [],
      logo: record.logo !== null,
      notice: record.notify ? "send" : "hold",
      problems: [],
      overPackage: false,
      category: record.category.subcategory ?? record.category.name,
      city: record.business.city,
      gaps: [],
    };
    const earlier = snapshot.records.find((item) => item.sourceId === record.sourceId);
    if (earlier) {
      if (earlier.email === null || !earlier.upgrade) counts.already++;
      else if (earlier.upgrade === "upgrade") counts.upgraded++;
      else counts.unpublishable++;
      line.createsBusiness = false;
      line.logo = false;
      if (earlier.email === null) {
        line.state = "erased";
        line.notice = "none";
        return line;
      }
      line.state = earlier.upgrade === "upgrade" ? "upgraded" : (earlier.upgrade ?? "already");
      if (earlier.email.toLowerCase() !== record.owner.email)
        line.problems.push("SOURCE_OTHER_ACCOUNT");
      if (earlier.delivery !== "waiting")
        line.notice = earlier.delivery === "sent" ? "sent" : "none";
      else if (!told.has(record.owner.email)) {
        // The file may release an e-mail an earlier run held back, or hold one that waits.
        told.add(record.owner.email);
        if (record.notify) counts.notify++;
        else counts.held++;
      }
      return line;
    }

    let account = accounts.get(record.owner.email);
    if (!account) {
      account = {
        email: record.owner.email,
        role: "member",
        approval: "pending",
        confirmed: true,
        businessLimit: newAccountBusinessLimit,
        businesses: [],
        made: true,
      };
      accounts.set(record.owner.email, account);
      counts.accounts++;
    } else {
      line.state = "attach";
      if (account.approval === "suspended") line.problems.push("ACCOUNT_SUSPENDED");
      if (account.role !== "member") line.problems.push("ACCOUNT_NOT_PERSONAL");
      else if (account.approval !== "suspended" && !account.confirmed)
        line.problems.push("ACCOUNT_UNCONFIRMED");
    }
    const claimed = snapshot.records.find(
      (item) => item.email?.toLowerCase() === record.owner.email && item.delivery !== "waiting",
    );
    if (claimed) line.notice = claimed.delivery === "sent" ? "sent" : "none";
    else if (!told.has(record.owner.email)) {
      told.add(record.owner.email);
      if (record.notify) counts.notify++;
      else counts.held++;
    }

    const same = account.businesses.some(
      (item) => importName(item.title) === importName(record.business.title),
    );
    if (same) {
      line.createsBusiness = false;
      line.logo = false;
      return line;
    }
    const root = categoryStep(categories, record.category.name, null);
    let parent: DirectoryCategory | null = null;
    if (root.kind === "conflict") line.problems.push("CATEGORY_CONFLICT");
    else if (root.kind === "found") parent = root.category;
    else {
      parent = { id: `new:${root.slug}`, name: root.name, slug: root.slug, parentId: null };
      categories.push(parent);
      line.newCategories.push(root.name);
    }
    // The main category the business ends under: a moved subcategory brings its own (0076).
    let main: DirectoryCategory | null = parent;
    let hasSub = false;
    if (parent && record.category.subcategory) {
      const sub = categoryStep(categories, record.category.subcategory, parent);
      hasSub = sub.kind !== "conflict";
      if (sub.kind === "found") {
        line.category = sub.category.name;
        main = categories.find((item) => item.id === sub.category.parentId) ?? parent;
      }
      if (sub.kind === "conflict") line.problems.push("CATEGORY_CONFLICT");
      else if (sub.kind === "create") {
        categories.push({
          id: `new:${sub.slug}`,
          name: sub.name,
          slug: sub.slug,
          parentId: parent.id,
        });
        line.newCategories.push(`${parent.name} / ${sub.name}`);
      }
    }
    if (parent && !record.category.subcategory) line.category = parent.name;
    const mainId = main?.id ?? null;
    line.gaps = missingBusinessParts({
      ...record.business,
      subcategoryId: hasSub ? "set" : null,
      categoryHasSubcategories:
        mainId !== null && categories.some((item) => item.parentId === mainId),
      hasLogo: record.logo !== null,
      hasCover: false,
      hasHours: false,
    });
    if (record.logo && unreadableLogos.has(record.sourceId)) line.problems.push("LOGO_UNREADABLE");
    account.businesses.push({ title: record.business.title, archived: false });
    counts.businesses++;
    counts.categories += line.newCategories.length;
    line.overPackage =
      account.businessLimit !== null &&
      account.businesses.filter((item) => !item.archived).length > account.businessLimit;
    return line;
  });
  return { lines, counts, blocked: lines.some((line) => line.problems.length > 0), categories };
}
