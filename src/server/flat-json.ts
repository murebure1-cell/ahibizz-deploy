function duplicateKeys(text: string) {
  const seen = new Set<string>();
  let depth = 0,
    keyExpected = false;
  for (let index = 0; index < text.length; index++) {
    const c = text[index];
    if (c === '"') {
      const start = index;
      while (++index < text.length) {
        if (text[index] === "\\") index++;
        else if (text[index] === '"') break;
      }
      if (depth === 1 && keyExpected) {
        const key = JSON.parse(text.slice(start, index + 1)) as string;
        if (seen.has(key)) return true;
        seen.add(key);
        keyExpected = false;
      }
    } else if (c === "{" || c === "[") {
      depth++;
      if (depth === 1) keyExpected = true;
    } else if (c === "}" || c === "]") depth--;
    else if (c === "," && depth === 1) keyExpected = true;
  }
  return false;
}
/** The body, given up as soon as it passes `max` bytes; empty when there is none. */
export async function readBytes(request: Request, max: number, tooLarge: () => never) {
  if (Number(request.headers.get("content-length")) > max) tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
/** The body as text of at most `max` characters, for the routes that parse it themselves. */
export async function readText(
  request: Request,
  max: number,
  tooLarge: () => never = () => {
    throw new RangeError("The request body is too large.");
  },
) {
  // A character takes at most three bytes, so no text within the limit is given up while reading.
  const text = new TextDecoder().decode(await readBytes(request, max * 3, tooLarge));
  if (text.length > max) tooLarge();
  return text;
}
/** The body as JSON of at most `max` bytes; `invalid` answers everything that is not JSON. */
export async function readJson(
  request: Request,
  max: number,
  invalid: () => never,
  tooLarge: () => never,
  keysOnce = false,
): Promise<unknown> {
  const bytes = await readBytes(request, max, tooLarge);
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      value: unknown = JSON.parse(text);
    if (keysOnce && duplicateKeys(text)) invalid();
    return value;
  } catch {
    invalid();
  }
}
/** The same for a small command, where a key said twice is refused. */
export function readFlatJson(
  request: Request,
  invalid: () => never,
  tooLarge: () => never,
  max = 4096,
) {
  return readJson(request, max, invalid, tooLarge, true);
}
