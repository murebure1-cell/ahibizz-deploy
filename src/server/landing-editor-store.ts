import { randomUUID } from "node:crypto";
import { unstable_cache } from "next/cache";
import type { Pool, PoolClient } from "pg";
import { cache } from "react";
import {
  defaultLandingDoc,
  type LandingDoc,
  parseLandingDoc,
  samePlaceholders,
  type TranslatedLocale,
  translatedLocales,
} from "../lib/landing-editor";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";
import { getDatabase } from "./db";
import { normalizeRasterImage } from "./media/normalize-image";

/*
 * The landing editor's store (canvas "AhiBizz uređivač naslovne", 2026-12-08), beside the app's
 * look in platform_settings: the draft he works on, the published page and the last versions he
 * published. Every write is the owner's, checked in the same transaction, and fenced by a
 * revision so a second tab cannot overwrite a newer draft.
 */
const settingKey = "landing.editor";
export const landingEditorTag = "ahibizz-landing-editor";
const historyLimit = 20;

export type LandingVersion = { at: string; doc: LandingDoc };
export type LandingEditorState = {
  revision: number;
  draft: LandingDoc;
  published: LandingDoc;
  history: LandingVersion[];
};

function blankState(): LandingEditorState {
  return { revision: 0, draft: defaultLandingDoc(), published: defaultLandingDoc(), history: [] };
}
function storedState(value: unknown): LandingEditorState {
  try {
    if (!value || typeof value !== "object") throw new Error("invalid");
    const { revision, draft, published, history } = value as Record<string, unknown>;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0)
      throw new Error("invalid");
    if (!Array.isArray(history)) throw new Error("invalid");
    return {
      revision,
      draft: parseLandingDoc(draft),
      published: parseLandingDoc(published),
      history: history.slice(0, historyLimit).map((item) => {
        const { at, doc } = item as Record<string, unknown>;
        if (typeof at !== "string" || !Number.isFinite(Date.parse(at))) throw new Error("invalid");
        return { at, doc: parseLandingDoc(doc) };
      }),
    };
  } catch {
    throw new AccountAccessError(503, "LANDING_UNAVAILABLE");
  }
}

type Translate = (key: string, bs: string) => Promise<Partial<Record<TranslatedLocale, string>>>;

export function createLandingEditorStore(
  auth: AuthService,
  pool: Pool,
  options: {
    allowedTexts: () => ReadonlySet<string>;
    allowedImages: () => ReadonlySet<string>;
    translate: Translate;
  },
) {
  const access = createAccountAccess(auth);
  /** Reads the state for update, lets `change` build the next one, and stores it. */
  async function write(
    headers: Headers,
    expected: number,
    change: (current: LandingEditorState) => Omit<LandingEditorState, "revision">,
    /** More to store in the same transaction, as the owner (an uploaded picture). */
    also?: (client: PoolClient, actorId: string) => Promise<void>,
  ) {
    if (!Number.isSafeInteger(expected) || expected < 0)
      throw new AccountAccessError(400, "INVALID_LANDING");
    const session = await access.session(headers);
    return accountTransaction(pool, async (client) => {
      const actor = await access.authority(client, session, true);
      await client.query(
        "INSERT INTO platform_settings(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO NOTHING",
        [settingKey, JSON.stringify(blankState())],
      );
      const { rows } = await client.query(
        "SELECT value FROM platform_settings WHERE key=$1 FOR UPDATE",
        [settingKey],
      );
      const current = storedState(rows[0].value);
      if (expected !== current.revision) throw new AccountAccessError(409, "LANDING_CHANGED");
      const next: LandingEditorState = { ...change(current), revision: expected + 1 };
      if (also) await also(client, actor.id);
      await client.query(
        "UPDATE platform_settings SET value=$2::jsonb,updated_at=now() WHERE key=$1",
        [settingKey, JSON.stringify(next)],
      );
      return next;
    });
  }
  const checked = (input: unknown) => {
    let doc: LandingDoc;
    try {
      doc = parseLandingDoc(input);
    } catch {
      throw new AccountAccessError(400, "INVALID_LANDING");
    }
    const allowed = options.allowedTexts();
    const pictures = options.allowedImages();
    if (
      Object.keys(doc.texts).some((key) => !allowed.has(key)) ||
      Object.keys(doc.images).some((key) => !pictures.has(key))
    )
      throw new AccountAccessError(400, "INVALID_LANDING");
    return doc;
  };
  return {
    async read(headers: Headers) {
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, session, true, "read");
        const { rows } = await client.query("SELECT value FROM platform_settings WHERE key=$1", [
          settingKey,
        ]);
        return { actor: actor.id, state: rows.length ? storedState(rows[0].value) : blankState() };
      });
    },
    /** The draft as sent: section order and looks, translations confirmed or written by hand. */
    async save(headers: Headers, expected: number, input: unknown) {
      const doc = checked(input);
      return write(headers, expected, (current) => ({ ...current, draft: doc }));
    },
    /**
     * A new Bosnian text for a built one: translated into the four languages first (outside the
     * transaction), then stored unchecked. Translations he wrote by hand stay his. The built text
     * itself, sent back, removes the change.
     */
    async setText(headers: Headers, expected: number, key: unknown, bs: unknown) {
      if (typeof key !== "string" || !options.allowedTexts().has(key))
        throw new AccountAccessError(400, "INVALID_LANDING");
      if (typeof bs !== "string" || !bs.trim() || bs.trim().length > 1200)
        throw new AccountAccessError(400, "INVALID_LANDING");
      const text = bs.trim();
      if (!samePlaceholders(key, text)) throw new AccountAccessError(400, "PLACEHOLDERS_CHANGED");
      const back = text === key;
      // The owner's session is checked before anything is sent out for translation.
      if (!back) await this.read(headers);
      const fresh = back ? {} : await options.translate(key, text).catch(() => ({}));
      return write(headers, expected, (current) => {
        const texts = { ...current.draft.texts };
        if (back) delete texts[key];
        else {
          const before = texts[key]?.translations ?? {};
          const translations: LandingDoc["texts"][string]["translations"] = {};
          for (const locale of translatedLocales) {
            const kept = before[locale];
            const made = fresh[locale];
            if (kept?.manual) translations[locale] = { ...kept, checked: false };
            else if (made && samePlaceholders(key, made))
              translations[locale] = { text: made, checked: false, manual: false };
          }
          texts[key] = { bs: text, translations };
        }
        return { ...current, draft: { ...current.draft, texts } };
      });
    },
    /**
     * A picture for a built sample photo: any JPEG, PNG or WebP up to 4 MB, made WebP of at most
     * 1600 px here (no metadata kept), stored, and put in the draft at that place.
     */
    async uploadImage(headers: Headers, expected: number, place: unknown, input: unknown) {
      if (typeof place !== "string" || !options.allowedImages().has(place))
        throw new AccountAccessError(400, "INVALID_LANDING");
      if (!(input instanceof Uint8Array) || input.byteLength < 1 || input.byteLength > 4 << 20)
        throw new AccountAccessError(400, "INVALID_IMAGE");
      // The owner's session is checked before the picture is decoded.
      await this.read(headers);
      // The shared normaliser: magic bytes, no animation, pixel limit, metadata dropped.
      const image = await normalizeRasterImage(input, {
        width: 1600,
        height: 1200,
        fit: "inside",
        withoutEnlargement: true,
      }).catch(() => {
        throw new AccountAccessError(400, "INVALID_IMAGE");
      });
      const id = randomUUID();
      // shortcut: a replaced picture stays stored; few and small, clean up if the table grows.
      return write(
        headers,
        expected,
        (current) => ({
          ...current,
          draft: { ...current.draft, images: { ...current.draft.images, [place]: id } },
        }),
        async (client, actorId) => {
          await client.query(
            "INSERT INTO landing_image(id,bytes,width,height,created_by) VALUES($1,$2,$3,$4,$5)",
            [id, image.bytes, image.width, image.height, actorId],
          );
        },
      );
    },
    publish(headers: Headers, expected: number) {
      return write(headers, expected, (current) => ({
        ...current,
        published: current.draft,
        history: [{ at: new Date().toISOString(), doc: current.draft }, ...current.history].slice(
          0,
          historyLimit,
        ),
      }));
    },
    /**
     * A published version, or the page as built ("built"), becomes the draft again; nothing is
     * published until he says so.
     */
    restore(headers: Headers, expected: number, at: unknown) {
      return write(headers, expected, (current) => {
        if (at === "built") return { ...current, draft: defaultLandingDoc() };
        const version = current.history.find((item) => item.at === at);
        if (!version) throw new AccountAccessError(404, "VERSION_NOT_FOUND");
        return { ...current, draft: version.doc };
      });
    },
  };
}

const published = unstable_cache(
  async () => {
    const db = getDatabase();
    if (!db.configured()) return defaultLandingDoc();
    const { rows } = await db.query(
      "SELECT value->'published' AS published FROM platform_settings WHERE key=$1",
      [settingKey],
    );
    return rows[0] ? parseLandingDoc(rows[0].published) : defaultLandingDoc();
  },
  [settingKey],
  { tags: [landingEditorTag], revalidate: 60 },
);

/** The published landing page; the built one when nothing was published or the read fails. */
export const readPublishedLanding = cache(async (): Promise<LandingDoc> => {
  try {
    return await published();
  } catch {
    return defaultLandingDoc();
  }
});

/** The draft, for the owner's preview only (the preview page checks the owner first). */
export async function readDraftLanding(): Promise<LandingDoc> {
  try {
    const db = getDatabase();
    if (!db.configured()) return defaultLandingDoc();
    const { rows } = await db.query(
      "SELECT value->'draft' AS draft FROM platform_settings WHERE key=$1",
      [settingKey],
    );
    return rows[0] ? parseLandingDoc(rows[0].draft) : defaultLandingDoc();
  } catch {
    return defaultLandingDoc();
  }
}

export function getLandingEditorStore(options: {
  allowedTexts: () => ReadonlySet<string>;
  allowedImages: () => ReadonlySet<string>;
  translate: Translate;
}) {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createLandingEditorStore(auth, pool, options) : null;
}

/**
 * A landing picture's bytes, only while the published page or the owner's draft shows it: a
 * replaced picture is not served on.
 */
export async function readLandingImage(id: string): Promise<Buffer | null> {
  const db = getDatabase();
  if (!db.configured()) return null;
  const { rows } = await db.query(
    `SELECT i.bytes FROM landing_image i JOIN platform_settings s ON s.key=$2
     WHERE i.id=$1::uuid AND $3::text IN (
       SELECT value FROM jsonb_each_text(COALESCE(s.value::jsonb #> '{published,images}', '{}'))
       UNION ALL
       SELECT value FROM jsonb_each_text(COALESCE(s.value::jsonb #> '{draft,images}', '{}')))`,
    [id, settingKey, id],
  );
  return (rows[0] as { bytes?: Buffer } | undefined)?.bytes ?? null;
}
