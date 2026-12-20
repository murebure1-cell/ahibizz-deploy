import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readPublicPersonStats } from "../src/lib/connections";
import { catalog } from "../src/lib/i18n/catalog";
import {
  formatMemberNumber,
  isMemberTier,
  memberCardTexts,
  memberCardTier,
  memberProfileUrl,
  sampleMember,
} from "../src/lib/member-card";
import { type QrMatrix, qrMatrix, qrPath } from "../src/lib/qr";

test("member numbers are written AB- and at least six digits", () => {
  assert.equal(formatMemberNumber(1), "AB-000001");
  assert.equal(formatMemberNumber(128), "AB-000128");
  assert.equal(formatMemberNumber(999999), "AB-999999");
  assert.equal(formatMemberNumber(1234567), "AB-1234567");
  for (const wrong of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => formatMemberNumber(wrong), /invalid_member_number/);
  assert.equal(formatMemberNumber(sampleMember.memberNumber), "AB-000128");
});

test("the card follows the package by the rule of Moj nalog", () => {
  const member = { role: "member", founder: false };
  assert.equal(memberCardTier({ ...member, package: null }), "basic");
  assert.equal(memberCardTier({ ...member, package: "basic" }), "basic");
  assert.equal(memberCardTier({ ...member, package: "startup" }), "startup");
  assert.equal(memberCardTier({ ...member, package: "business" }), "business");
  // Enterprise is an offer, never a package an account holds; an unknown value falls to Basic.
  assert.equal(memberCardTier({ ...member, package: "enterprise" }), "basic");
  // The founder shows Business; the administration account carries no card.
  assert.equal(memberCardTier({ role: "member", founder: true, package: null }), "business");
  assert.equal(memberCardTier({ role: "owner", founder: true, package: "basic" }), "business");
  assert.equal(memberCardTier({ role: "owner", founder: false, package: "business" }), null);
  assert.ok(isMemberTier("enterprise"));
  assert.ok(!isMemberTier("gold"));
});

test("the QR code leads to the public profile on the public address", () => {
  assert.equal(
    memberProfileUrl("https://ahibizz.com", "u_8hW2kq"),
    "https://ahibizz.com/ljudi/u_8hW2kq",
  );
  assert.equal(
    memberProfileUrl("https://ahibizz.com/", "a b/c"),
    "https://ahibizz.com/ljudi/a%20b%2Fc",
  );
});

test("the public profile carries the card's package and never a member number", () => {
  const base = { businesses: 1, friends: null, joinedYear: 2026 };
  assert.deepEqual(readPublicPersonStats({ ...base, membership: "startup" }), {
    ...base,
    membership: "startup",
    badges: [],
  });
  assert.deepEqual(readPublicPersonStats({ ...base, membership: null, memberNumber: 128 }), {
    ...base,
    membership: null,
    badges: [],
  });
  // Reviews, reels and the month of joining; null is "she hides it", a malformed one is left out.
  assert.deepEqual(
    readPublicPersonStats({
      ...base,
      membership: null,
      reviews: 12,
      reels: null,
      joinedMonth: "2026-11",
    }),
    { ...base, membership: null, badges: [], reviews: 12, reels: null, joinedMonth: "2026-11" },
  );
  assert.deepEqual(
    readPublicPersonStats({ ...base, membership: null, reviews: -1, reels: "3", joinedMonth: 11 }),
    { ...base, membership: null, badges: [] },
  );
  // Earned badges pass; an unknown one is dropped, and so is "top", no longer a member badge (9b).
  assert.deepEqual(
    readPublicPersonStats({
      ...base,
      membership: null,
      badges: ["early", "gold", "top", "reviewer"],
    })?.badges,
    ["early", "reviewer"],
  );
  assert.equal(readPublicPersonStats({ ...base, membership: "enterprise" }), null);
  assert.equal(readPublicPersonStats({ ...base, membership: "gold" }), null);
  assert.equal(readPublicPersonStats(base), null);
});

test("every card text has a translation and says what the board says", () => {
  for (const text of Object.values(memberCardTexts)) assert.ok(catalog[text], text);
  assert.equal(
    memberCardTexts.legal,
    "Kartica je članska kartica AhiBizz zajednice. Nije platna kartica.",
  );
  assert.equal(memberCardTexts.backHint, "Skeniraj QR kod i otvori profil");
  // A card never claims a checked identity, a Halal mark, investment rights or a payment.
  for (const text of Object.values(memberCardTexts))
    assert.doesNotMatch(text, /verifik|halal|investic|plaćanj/i, text);
});

/*
 * A small reader for the codes our encoder writes (versions 1–10, error correction M, byte
 * mode), so the test checks the text that comes back out rather than trusting the encoder.
 */
const alignment: Record<number, number[]> = {
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};
// Error correction M: [blocks, data codewords] groups per version.
const blocksM: Record<number, [number, number][]> = {
  1: [[1, 16]],
  2: [[1, 28]],
  3: [[1, 44]],
  4: [[2, 32]],
  5: [[2, 43]],
  6: [[4, 27]],
  7: [[4, 31]],
  8: [
    [2, 38],
    [2, 39],
  ],
  9: [
    [3, 36],
    [2, 37],
  ],
  10: [
    [4, 43],
    [1, 44],
  ],
};
const masks = [
  (r: number, c: number) => (r + c) % 2 === 0,
  (r: number) => r % 2 === 0,
  (_r: number, c: number) => c % 3 === 0,
  (r: number, c: number) => (r + c) % 3 === 0,
  (r: number, c: number) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r: number, c: number) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r: number, c: number) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r: number, c: number) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function readQr({ size, dark }: QrMatrix): { level: string; text: string } {
  const at = (r: number, c: number) => dark[r * size + c];
  const version = (size - 17) / 4;
  assert.ok(Number.isInteger(version) && version >= 1 && version <= 10, `version ${version}`);
  // Format information beside the top-left finder, read the way it was written.
  let format = 0;
  for (let i = 0; i < 15; i++) {
    const row = i < 6 ? i : i < 8 ? i + 1 : size - 15 + i;
    if (at(row, 8)) format |= 1 << i;
  }
  const data = (format ^ 0x5412) >> 10;
  const level = ["M", "L", "H", "Q"][data >> 3] ?? "?";
  const mask = masks[data & 7] as (r: number, c: number) => boolean;
  // Which modules belong to fixed patterns rather than data.
  const fixed = new Set<number>();
  const mark = (r: number, c: number) => fixed.add(r * size + c);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) mark(r, c);
  for (let r = 0; r < 9; r++) for (let c = size - 8; c < size; c++) mark(r, c);
  for (let r = size - 8; r < size; r++) for (let c = 0; c < 9; c++) mark(r, c);
  for (let i = 0; i < size; i++) {
    mark(6, i);
    mark(i, 6);
  }
  const centres = alignment[version] ?? [];
  for (const r of centres)
    for (const c of centres) {
      if (
        (r === 6 && c === 6) ||
        (r === 6 && c === centres.at(-1)) ||
        (c === 6 && r === centres.at(-1))
      )
        continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) mark(r + dr, c + dc);
    }
  if (version >= 7)
    for (let i = 0; i < 6; i++)
      for (let j = size - 11; j < size - 8; j++) {
        mark(i, j);
        mark(j, i);
      }
  // Data bits in the zigzag order, unmasked.
  const bits: number[] = [];
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const c of [col, col - 1])
        if (!fixed.has(row * size + c)) bits.push(Number(at(row, c) !== mask(row, c)));
    }
    upward = !upward;
  }
  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    codewords.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  // Undo the interleaving of the data codewords; the error correction is not needed for a clean
  // matrix.
  const blocks: number[][] = [];
  for (const [count, length] of blocksM[version] ?? [])
    for (let b = 0; b < count; b++) blocks.push(new Array(length));
  let index = 0;
  const longest = Math.max(...blocks.map((block) => block.length));
  for (let i = 0; i < longest; i++)
    for (const block of blocks) if (i < block.length) block[i] = codewords[index++] ?? 0;
  const stream = blocks.flat();
  const streamBits = stream.flatMap((byte) =>
    Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1),
  );
  let position = 0;
  const take = (n: number) => {
    let value = 0;
    for (let i = 0; i < n; i++) value = (value << 1) | (streamBits[position++] ?? 0);
    return value;
  };
  assert.equal(take(4), 0b0100, "byte mode");
  const length = take(version < 10 ? 8 : 16);
  const bytes = Array.from({ length }, () => take(8));
  return { level, text: Buffer.from(bytes).toString("utf8") };
}

test("the QR code encodes exactly the profile address, error correction M", () => {
  for (const url of [
    "https://ahibizz.com/ljudi/u_8hW2kq",
    memberProfileUrl("https://ahibizz.com", "Zq3Pc9xYv7LmN2bT4wHs6KdR1fGjA0eU"),
    `https://ahibizz.com/ljudi/${"x".repeat(150)}`,
  ]) {
    const matrix = qrMatrix(url);
    assert.equal(matrix.dark.length, matrix.size * matrix.size);
    assert.deepEqual(readQr(matrix), { level: "M", text: url });
    // The same address always gives the same code.
    assert.deepEqual(qrMatrix(url), matrix);
  }
  assert.throws(() => qrMatrix(""), /invalid_qr_text/);
});

test("the QR path draws every dark module once and nothing else", () => {
  const matrix = qrMatrix("https://ahibizz.com/ljudi/u_8hW2kq");
  const drawn = new Set<number>();
  for (const [, x, y, width] of qrPath(matrix).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
    for (let i = 0; i < Number(width); i++) {
      const cell = Number(y) * matrix.size + Number(x) + i;
      assert.ok(!drawn.has(cell));
      drawn.add(cell);
    }
  assert.equal(drawn.size, matrix.dark.filter(Boolean).length);
  for (const cell of drawn) assert.ok(matrix.dark[cell]);
});

test("migration 0073 gives every account a fixed, unique member number in joining order", () => {
  const sql = readFileSync(
    new URL("../db/migrations/0073_member_number.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /CREATE SEQUENCE auth_user_member_number_seq/);
  assert.match(sql, /row_number\(\) OVER \(ORDER BY "createdAt", id\)/);
  assert.match(sql, /SET DEFAULT nextval\('auth_user_member_number_seq'\)/);
  assert.match(sql, /SET NOT NULL/);
  assert.match(sql, /UNIQUE \(member_number\)/);
  assert.match(sql, /BEFORE UPDATE OF member_number ON auth_user/);
  // Only auth_user changes; nothing is dropped.
  assert.doesNotMatch(sql, /\bDROP\b/i);
});
