import { searchInput } from "./content-hub";
import { type HelpTopicId, matchHelpTopic } from "./help-center";
import { msg } from "./i18n/translate";

/*
 * "Pitaj AhiDota" on the web home (board RacPocetna, 2026-12-03). Dot fronts the help that exists:
 * the help centre's topics and their answers (lib/help-center.ts). It has no other knowledge and
 * says so; a question it cannot place goes on to the search and to the help centre.
 */

/** The three questions under Dot's field; each one is a help topic, answered by its own text. */
export const dotSuggestions: readonly { label: string; topic: HelpTopicId }[] = [
  { label: msg("Kako zakazati termin?"), topic: "rezervacije" },
  { label: msg("Kako objaviti djelatnost?"), topic: "djelatnost" },
  { label: msg("Kako objaviti reel?"), topic: "reels" },
];

/** The longest question Dot takes; the server refuses a longer one (server/dot). */
export const dotQuestionMax = 300;

export type DotReply =
  | { kind: "topic"; topic: HelpTopicId; question: string }
  | { kind: "unknown"; question: string }
  // The three below come from asking the server (server/dot), for a signed-in person only.
  | { kind: "asking"; question: string }
  | { kind: "limit"; question: string }
  | {
      kind: "model";
      question: string;
      answer: string;
      topic: HelpTopicId | null;
      search: string | null;
    };

/**
 * What Dot does with a question: the help centre's topic when its words find one, otherwise it
 * says it does not know. It never makes up an answer. An empty question asks nothing.
 */
export function askDot(value: string): Extract<DotReply, { kind: "topic" | "unknown" }> | null {
  const question = searchInput(value);
  if (!question) return null;
  const topic = matchHelpTopic(question);
  return topic ? { kind: "topic", topic, question } : { kind: "unknown", question };
}

/** Where Dot's eyes look while a question is typed: along the line, as far as the text goes. */
export function dotLook(length: number): { x: number; y: number } {
  const share = Math.max(0, Math.min(1, length / 36));
  return { x: Math.round((share * 14 - 7) * 10) / 10, y: 3 };
}
