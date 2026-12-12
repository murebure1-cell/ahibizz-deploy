import { messageImageBox, messageImageMaxBytes } from "../../lib/messaging";
import { normalizeRasterImage, RasterImageError } from "../media/normalize-image";
import { MessagingAccessError } from "./validation";

export type MessagePicture = { bytes: Buffer; thumb: Buffer; width: number; height: number };
/** The small copy never outgrows what the table takes (migration 0096). */
const maxThumbBytes = 262144;

/**
 * The picture as it is stored: read as one still JPEG, PNG or WebP by its bytes (whatever its
 * name or declared type says), turned upright, fitted into the box and written again as WebP.
 * Nothing of the file's metadata is carried over, so neither EXIF nor the place where it was
 * taken reaches the other person. The small copy for the bubble is made from the stored picture.
 */
export async function normalizeMessageImage(input: Uint8Array): Promise<MessagePicture> {
  try {
    if (!(input instanceof Uint8Array) || input.byteLength === 0)
      throw new RasterImageError(400, "MEDIA_INVALID");
    if (input.byteLength > messageImageMaxBytes) throw new RasterImageError(413, "MEDIA_TOO_LARGE");
    const full = await normalizeRasterImage(input, {
      width: messageImageBox.width,
      height: messageImageBox.height,
      fit: "inside",
      withoutEnlargement: true,
    });
    const small = await normalizeRasterImage(full.bytes, {
      width: messageImageBox.thumb,
      height: messageImageBox.thumb,
      fit: "inside",
      withoutEnlargement: true,
    });
    if (small.bytes.byteLength > maxThumbBytes) throw new RasterImageError(413, "MEDIA_TOO_LARGE");
    return { bytes: full.bytes, thumb: small.bytes, width: full.width, height: full.height };
  } catch (error) {
    if (error instanceof RasterImageError) throw new MessagingAccessError(error.status, error.code);
    throw new MessagingAccessError(400, "MEDIA_INVALID");
  }
}
