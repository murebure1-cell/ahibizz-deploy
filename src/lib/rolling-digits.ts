/**
 * The pieces of a number written out for rolling digit columns (AnimWebPaketi): every Latin digit
 * becomes a column that rolls from 0 to it, anything else (separators, a space, the currency)
 * stands still. `index` counts the columns from the start, for their 40 ms stagger (on a still
 * text, the columns before it, which also tells it apart). A 0 rests on
 * the strip's last cell (10), so it rolls through all of 1 to 9 like the other digits.
 */
export type RollingPart =
  | { kind: "digit"; digit: number; rest: number; index: number }
  | { kind: "text"; text: string; index: number };

/** The cells of one column: 0 to 9 and a closing 0. */
export const rollingStrip = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0"] as const;

export function rollingParts(text: string): RollingPart[] {
  const parts: RollingPart[] = [];
  let index = 0;
  for (const character of text) {
    if (character >= "0" && character <= "9") {
      const digit = Number(character);
      parts.push({ kind: "digit", digit, rest: digit === 0 ? 10 : digit, index });
      index += 1;
      continue;
    }
    const last = parts.at(-1);
    if (last?.kind === "text") last.text += character;
    else parts.push({ kind: "text", text: character, index });
  }
  return parts;
}
