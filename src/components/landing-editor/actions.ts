"use server";
import { revalidatePath, updateTag } from "next/cache";
import { headers } from "next/headers";
import { landingEditorPath } from "../../lib/landing-editor";
import { AccountAccessError } from "../../server/auth/accounts";
import {
  landingEditableImages,
  landingEditableTexts,
  translateLandingText,
} from "../../server/landing-content";
import {
  getLandingEditorStore,
  type LandingEditorState,
  landingEditorTag,
} from "../../server/landing-editor-store";

export type LandingEditorReply =
  | { ok: true; state: LandingEditorState }
  | { ok: false; message: string; conflict?: boolean };

const store = () =>
  getLandingEditorStore({
    allowedTexts: landingEditableTexts,
    allowedImages: landingEditableImages,
    translate: translateLandingText,
  });

/** Runs one change as the owner the page was drawn for, and says what happened in his words. */
async function run(
  actor: unknown,
  change: (
    service: NonNullable<ReturnType<typeof store>>,
    h: Headers,
  ) => Promise<LandingEditorState>,
  published = false,
): Promise<LandingEditorReply> {
  const service = store();
  if (!service || typeof actor !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(actor))
    return { ok: false, message: "Uređivač trenutno nije dostupan." };
  const h = new Headers(await headers());
  h.set("X-AhiBizz-Account-ID", actor);
  try {
    const state = await change(service, h);
    if (published) {
      updateTag(landingEditorTag);
      revalidatePath("/");
    }
    // The browser's way back would otherwise show the editor as it was first opened.
    revalidatePath(landingEditorPath);
    return { ok: true, state };
  } catch (error) {
    const status = error instanceof AccountAccessError ? error.status : 503;
    const code = error instanceof AccountAccessError ? error.code : "";
    if (status === 409)
      return {
        ok: false,
        conflict: true,
        message: "U drugoj kartici sačuvana je novija verzija. Učitaj je prije nastavka.",
      };
    return {
      ok: false,
      message:
        code === "PLACEHOLDERS_CHANGED"
          ? "Tekst mora zadržati dijelove u vitičastim zagradama, npr. {count}."
          : code === "INVALID_IMAGE"
            ? "Slika mora biti JPG, PNG ili WEBP."
            : status === 400 || status === 404
              ? "Provjeri unesene vrijednosti."
              : status === 401 || status === 403
                ? "Za ovu izmjenu potrebna je administratorska prijava."
                : "Spremanje nije potvrđeno. Osvježi uređivač i provjeri nacrt.",
    };
  }
}

export async function saveLanding(actor: string, revision: number, doc: unknown) {
  return run(actor, (service, h) => service.save(h, revision, doc));
}
export async function setLandingText(actor: string, revision: number, key: string, bs: string) {
  return run(actor, (service, h) => service.setText(h, revision, key, bs));
}
export async function publishLanding(actor: string, revision: number) {
  return run(actor, (service, h) => service.publish(h, revision), true);
}
export async function restoreLanding(actor: string, revision: number, at: string) {
  return run(actor, (service, h) => service.restore(h, revision, at));
}
/** A picture for a built sample photo, sent as form data (the editor shrinks it first). */
export async function uploadLandingImage(
  actor: string,
  revision: number,
  place: string,
  form: FormData,
) {
  const file = form.get("slika");
  if (!(file instanceof File)) return { ok: false, message: "Izaberi sliku." } as const;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return run(actor, (service, h) => service.uploadImage(h, revision, place, bytes));
}
