import { categoryKeywords } from "./category-keywords";

/**
 * "Predložena kategorija" (owner decision 2026-12-02): from a business's name and description
 * the app proposes a category, and the owner takes it with one press. Nothing here chooses a
 * category by itself. It runs in the browser, needs no network and only ever returns ids from
 * the list it was given.
 */

export type SuggestionCategory = {
  id: string;
  name: string;
  slug?: string;
  parentId: string | null;
};
export type CategorySuggestion = { categoryId: string; subcategoryId: string | null };

/** Lower case, đ as dj, no diacritics, only letters and digits between single spaces. */
export function foldText(value: string): string {
  return value
    .toLocaleLowerCase("bs")
    .replaceAll("đ", "dj")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * One word of a keyword against one word of the text. Bosnian changes the ending of a word
 * (mesnica, mesnice; restoran, restorana), so a word of five or more letters that ends in a
 * vowel also matches without that vowel, and a word of four or more matches as a beginning
 * with an ending of at most five letters. Shorter words (sir, med, spa) only match whole, and so
 * does a keyword word written with a leading "=" ("=market" is not "marketing", "=pita" is not
 * "pitanja").
 */
function wordMatches(keyword: string, word: string): boolean {
  if (keyword.startsWith("=")) return word === keyword.slice(1);
  if (keyword.length < 4) return word === keyword;
  const stem = keyword.length >= 5 && /[aeiou]$/.test(keyword) ? keyword.slice(0, -1) : keyword;
  return word.startsWith(stem) && word.length - stem.length <= 5;
}

function phraseIn(phrase: readonly string[], words: readonly string[]): boolean {
  for (let start = 0; start + phrase.length <= words.length; start++)
    if (phrase.every((part, index) => wordMatches(part, words[start + index] as string)))
      return true;
  return false;
}

/** A hit in the name counts three times one in the description; longer phrases count more. */
const titleWeight = 3;
const descriptionWeight = 1;
/** One word of the name, or two of the description, before anything is proposed. */
const minimumScore = 2;

function score(
  phrases: readonly (readonly string[])[],
  title: readonly string[],
  description: readonly string[],
) {
  let total = 0;
  for (const phrase of phrases) {
    if (phraseIn(phrase, title)) total += titleWeight * phrase.length;
    else if (phraseIn(phrase, description)) total += descriptionWeight * phrase.length;
  }
  return total;
}

/**
 * The category the name and description point to, or null when nothing points clearly: too
 * little matched, or two main categories match equally. A subcategory wins over its own main
 * category; two subcategories of one main category that tie leave only the main category.
 */
export function suggestCategory(
  text: { title?: string | null; description?: string | null },
  categories: readonly SuggestionCategory[],
): CategorySuggestion | null {
  const title = foldText(text.title ?? "")
    .split(" ")
    .filter(Boolean);
  const description = foldText(text.description ?? "")
    .split(" ")
    .filter(Boolean);
  if (!title.length && !description.length) return null;
  const byId = new Map(categories.map((category) => [category.id, category]));
  const scored: { category: SuggestionCategory; points: number }[] = [];
  for (const category of categories) {
    // A main category with subcategories is mostly reached through them. A main category
    // without any (Mesnice, Smještaj), or with general words of its own (Ljepota i njega), has
    // keywords too.
    const words = [
      ...((category.slug && categoryKeywords[category.slug]) || []),
      foldText(category.name),
    ];
    const phrases = [...new Set(words)]
      .map((phrase) => phrase.split(" ").filter(Boolean))
      .filter((phrase) => phrase.length > 0);
    const points = score(phrases, title, description);
    if (points > 0) scored.push({ category, points });
  }
  if (!scored.length) return null;
  const best = Math.max(...scored.map(({ points }) => points));
  if (best < minimumScore) return null;
  const top = scored.filter(({ points }) => points === best).map(({ category }) => category);
  const mains = new Set(top.map((category) => category.parentId ?? category.id));
  if (mains.size !== 1) return null;
  const [categoryId] = [...mains] as [string];
  const main = byId.get(categoryId);
  if (!main || main.parentId !== null) return null;
  const subs = top.filter((category) => category.parentId === categoryId);
  if (subs.length === 1) return { categoryId, subcategoryId: (subs[0] as SuggestionCategory).id };
  // Only the main category matched, or several of its subcategories equally.
  return { categoryId, subcategoryId: null };
}

/**
 * The proposal worth showing next to the current choice: none when there is nothing to
 * propose or when the owner already chose exactly that.
 */
export function suggestionToShow(
  suggestion: CategorySuggestion | null,
  current: { categoryId: string; subcategoryId: string | null },
): CategorySuggestion | null {
  if (!suggestion) return null;
  if (suggestion.categoryId !== current.categoryId) return suggestion;
  // The same main category: a proposal without a subcategory never asks to drop the one the
  // owner chose, and the exact same choice needs no proposal.
  if (suggestion.subcategoryId === null) return null;
  if (suggestion.subcategoryId === (current.subcategoryId || null)) return null;
  return suggestion;
}

/**
 * The choice after the owner pressed "Izaberi": exactly the proposal. Until then the choice is
 * whatever the owner picked, so this is the only way a proposal becomes the category.
 */
export function acceptSuggestion(suggestion: CategorySuggestion): {
  categoryId: string;
  subcategoryId: string;
} {
  return { categoryId: suggestion.categoryId, subcategoryId: suggestion.subcategoryId ?? "" };
}
