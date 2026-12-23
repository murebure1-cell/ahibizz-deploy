import type { PoolClient } from "pg";
import { communityRules } from "../../lib/community-rules";
import { contentSearchKey } from "../../lib/content-hub";
import {
  type ContentText,
  changedWords,
  type HelpText,
  leftBehind,
  type TextFilter,
  type TextPage,
  type TextView,
  type TextWords,
  textsPerPage,
  wordsProblem,
} from "../../lib/content-texts";
import { helpTopicIds, helpTopics } from "../../lib/help-center";
import { catalog } from "../../lib/i18n/catalog";
import { type Locale, locales } from "../../lib/i18n/locales";
import { refuse } from "./http";

/** Reading and changing the website's words (0135); src/server/content-texts.ts puts them on it. */
type Query = Pick<PoolClient, "query">;

// Members accept the community rules under a version (lib/community-rules.ts): new words there
// need a new version, so they change only with a release.
const rules: ReadonlySet<string> = new Set(communityRules);
const editable = (source: unknown): source is string =>
  typeof source === "string" && Object.hasOwn(catalog, source) && !rules.has(source);

type Stored = { source: string; words: TextWords; updated: Date };
const columns = "source, words, updated_at AS updated";
/** The changed texts, the last changed first. */
async function changes(client: Query): Promise<Map<string, Stored>> {
  const { rows } = await client.query<Stored>(
    `SELECT ${columns} FROM content_text ORDER BY updated_at DESC, source`,
  );
  return new Map(rows.filter((row) => editable(row.source)).map((row) => [row.source, row]));
}
const builtWords = (source: string) =>
  ({ bs: source, ...catalog[source] }) as Record<Locale, string>;
const textOf = (source: string, row?: Stored): ContentText => ({
  built: builtWords(source),
  changed: row?.words ?? {},
  updatedAt: row?.updated.toISOString() ?? null,
});

/** The search reads the built words and the changed ones, in every language. */
export async function readTexts(client: Query, { show, q, page }: TextView): Promise<TextPage> {
  const changed = await changes(client);
  const words = contentSearchKey(q);
  const found = (text: ContentText) =>
    !words ||
    [...Object.values(text.built), ...Object.values(text.changed)].some((said) =>
      contentSearchKey(said).includes(words),
    );
  const touched = [...changed].map(([source, row]) => textOf(source, row)).filter(found);
  const lists: Record<TextFilter, ContentText[]> = {
    svi: Object.keys(catalog)
      .filter(editable)
      .map((source) => textOf(source, changed.get(source)))
      .filter(found),
    izmijenjeni: touched,
    "bez-prijevoda": touched.filter((text) => leftBehind(text.changed).length > 0),
  };
  return {
    counts: {
      svi: lists.svi.length,
      izmijenjeni: touched.length,
      "bez-prijevoda": lists["bez-prijevoda"].length,
    },
    rows: lists[show].slice((page - 1) * textsPerPage, page * textsPerPage),
  };
}

/** How many texts say something new in Bosnian and still the old thing in another language. */
export async function countLeftBehind(client: Query): Promise<number> {
  return [...(await changes(client)).values()].filter((row) => leftBehind(row.words).length > 0)
    .length;
}

/** The questions of the help page with their answers, in the page's order. */
export async function readHelp(client: Query): Promise<HelpText[]> {
  const changed = await changes(client);
  return helpTopicIds.map((id) => {
    const { label, question, answer } = helpTopics[id];
    return {
      id,
      label: changed.get(label)?.words.bs ?? label,
      question: textOf(question, changed.get(question)),
      answer: textOf(answer, changed.get(answer)),
    };
  });
}

const record = (value: unknown) =>
  (value && typeof value === "object" ? value : {}) as Record<string, unknown>;

/** `{ source, words, hold, expected }`: the words of all five languages, as they stand in the form. */
export async function saveText(
  client: Query,
  { actorId, body }: { actorId: string; body: unknown },
): Promise<ContentText> {
  const { source, words, hold, expected } = record(body);
  if (!editable(source)) return refuse(404, "NOT_FOUND");
  const sent = record(words) as Record<Locale, string>;
  for (const locale of locales) {
    const said: unknown = sent[locale];
    if (typeof said !== "string" || (said.trim() && wordsProblem(source, said.trim())))
      refuse(400, "INVALID_INPUT");
  }
  // One change at a time: a text that has no row yet holds nothing else to lock.
  await client.query("LOCK TABLE content_text IN SHARE ROW EXCLUSIVE MODE");
  const before = (
    await client.query<Stored>(`SELECT ${columns} FROM content_text WHERE source=$1`, [source])
  ).rows[0];
  if ((before?.updated.toISOString() ?? null) !== expected) refuse(409, "TEXT_CHANGED");
  const kept = changedWords(builtWords(source), sent, hold === true);
  if (Object.keys(kept).length === 0) {
    await client.query("DELETE FROM content_text WHERE source=$1", [source]);
    return textOf(source);
  }
  const { rows } = await client.query<Stored>(
    `INSERT INTO content_text (source, words, updated_by) VALUES ($1,$2::jsonb,$3)
     ON CONFLICT (source) DO UPDATE
       SET words=EXCLUDED.words, updated_by=EXCLUDED.updated_by, updated_at=clock_timestamp()
     RETURNING ${columns}`,
    [source, JSON.stringify(kept), actorId],
  );
  return textOf(source, rows[0]);
}

/** What "Prevedi" may send out: a text of the website and its new Bosnian words, nothing else. */
export function readTranslationRequest(body: unknown): { source: string; bs: string } {
  const { source, bs } = record(body);
  if (!editable(source)) return refuse(404, "NOT_FOUND");
  const words = typeof bs === "string" ? bs.trim() : "";
  if (!words || wordsProblem(source, words)) refuse(400, "INVALID_INPUT");
  return { source, bs: words };
}
