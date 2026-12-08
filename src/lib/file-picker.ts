/**
 * Whether a photo picker opened from this page is still open. On a phone the system picker and
 * the camera blur the window and hide the page; private views that conceal themselves when the
 * page is left ask this first, or the chosen file would arrive in a concealed, reset form and
 * be dropped. The picker counts as closed when its input changes or is cancelled, or when the
 * page is shown again.
 */
let open = false;
let watching = false;

const fileInput = (target: EventTarget | null) =>
  typeof HTMLInputElement !== "undefined" &&
  target instanceof HTMLInputElement &&
  target.type === "file";

export function watchFilePicker(root: Pick<Document, "addEventListener"> = document) {
  if (watching) return;
  watching = true;
  root.addEventListener(
    "click",
    (event) => {
      if (fileInput(event.target)) open = true;
    },
    true,
  );
  for (const type of ["change", "cancel"])
    root.addEventListener(
      type,
      (event) => {
        if (fileInput(event.target)) open = false;
      },
      true,
    );
}

export const filePickerOpen = () => open;

/** The page is shown again: whatever the picker did, it is closed now. */
export function filePickerClosed() {
  open = false;
}
