import {
  messageImageBox,
  messageImageMaxBytes,
  messageImageMaxPixels,
  messageImageTypes,
} from "../../lib/messaging";

/** Whether the browser names the chosen file as one of the three formats a message takes. */
export function messagePictureAllowed(file: Blob): boolean {
  return (messageImageTypes as readonly string[]).includes(file.type) && file.size > 0;
}

/**
 * A photo straight from a phone's camera is often larger than the server takes, in bytes or in
 * pixels. Such a file is drawn smaller on the device, into the box the server would fit it into
 * anyway, and goes as JPEG; a file within the limits goes as it is. Either way the server reads
 * the bytes itself, fits them and writes them again without the file's metadata.
 */
export async function fitMessagePicture(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (failure) {
    // A file this browser cannot draw is still the server's to judge, if it is small enough.
    if (file.size <= messageImageMaxBytes) return file;
    throw failure;
  }
  try {
    if (file.size <= messageImageMaxBytes && bitmap.width * bitmap.height <= messageImageMaxPixels)
      return file;
    const scale = Math.min(
      1,
      messageImageBox.width / bitmap.width,
      messageImageBox.height / bitmap.height,
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("picture_not_fitted");
    // JPEG has no transparency: what was see-through stands on white, not on black.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const fitted = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9),
    );
    if (fitted?.type !== "image/jpeg" || fitted.size > messageImageMaxBytes)
      throw new Error("picture_not_fitted");
    return fitted;
  } finally {
    bitmap.close();
  }
}
