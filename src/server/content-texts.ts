import { unstable_cache } from "next/cache";
import { cache } from "react";
import type { TextWords } from "../lib/content-texts";
import { catalog } from "../lib/i18n/catalog";
import type { Locale } from "../lib/i18n/locales";
import { getDatabase } from "./db";

/**
 * The words of the website that the administration changed (content_text, 0135;
 * src/server/admin/texts.ts writes them). Every page asks for them, so they are kept: a save
 * refreshes them at once, another server follows within a minute.
 */
export const contentTextsTag = "ahibizz-content-texts";

// Every page would otherwise wait for a database that does not answer.
let pausedUntil = 0;
const changedTexts = unstable_cache(
  async (): Promise<Record<string, TextWords>> => {
    const database = getDatabase();
    if (!database.configured()) return {};
    if (Date.now() < pausedUntil) throw new Error("Changed texts are not read for a moment");
    try {
      const { rows } = await database.query("SELECT source, words FROM content_text");
      return Object.fromEntries(
        (rows as { source: string; words: TextWords }[])
          // A text that a later release wrote anew has left the catalogue.
          .filter((row) => Object.hasOwn(catalog, row.source))
          .map((row) => [row.source, row.words]),
      );
    } catch (error) {
      pausedUntil = Date.now() + 30_000;
      throw error;
    }
  },
  ["content-texts-v1"],
  { tags: [contentTextsTag], revalidate: 60 },
);

/** What this language reads in place of the built words; nothing when that cannot be told. */
export const contentTextOverrides = cache(
  async (locale: Locale): Promise<Record<string, string>> => {
    try {
      return Object.fromEntries(
        Object.entries(await changedTexts()).flatMap(([source, words]) =>
          words[locale] === undefined ? [] : [[source, words[locale]]],
        ),
      );
    } catch {
      return {};
    }
  },
);
