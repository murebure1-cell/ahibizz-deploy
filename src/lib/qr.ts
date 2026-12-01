import qrcode from "qrcode-generator";

/**
 * A QR code as dark modules, drawn by the caller as SVG in the card's own colours. The encoding
 * (byte mode, error correction M, the smallest version that fits) is done by qrcode-generator
 * (MIT, no dependencies), pinned in package.json; nothing here talks to a network.
 */
export type QrMatrix = { size: number; dark: readonly boolean[] };

export function qrMatrix(text: string): QrMatrix {
  if (!text || text.length > 512) throw new Error("invalid_qr_text");
  const code = qrcode(0, "M");
  code.addData(text, "Byte");
  code.make();
  const size = code.getModuleCount();
  const dark: boolean[] = [];
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) dark.push(code.isDark(row, col));
  return { size, dark };
}

/** One SVG path of 1×1 squares, one per dark module, in module units from the top-left. */
export function qrPath(matrix: QrMatrix): string {
  let path = "";
  for (let row = 0; row < matrix.size; row++) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.dark[row * matrix.size + col]) {
        col++;
        continue;
      }
      // A run of dark modules in one row is one rectangle.
      let end = col + 1;
      while (end < matrix.size && matrix.dark[row * matrix.size + end]) end++;
      path += `M${col} ${row}h${end - col}v1h${col - end}z`;
      col = end;
    }
  }
  return path;
}
