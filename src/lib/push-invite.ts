/** Where this device remembers that the invitation to switch notifications on was shown. */
export const pushInviteKey = "ahibizz.push-invite.v1";
/** "Dozvole uređaja" in the installed app marks itself closed here (pwa/AppPermissions.tsx). */
export const deviceSetupKey = "ahibizz.device-permissions.v1";

/**
 * Whether "Uključi obavijesti" comes up: a sheet that says what the notifications are for before
 * the device asks its own question. It is shown at most once per device and never again, whatever
 * the answer; the switch in Postavke stays the way to change one's mind.
 *
 * Nothing is offered where the device cannot take notifications, where the person has already
 * answered the device (allowed or refused), or where they are already on. In the installed app
 * "Dozvole uređaja" comes first with its own row for notifications, so the sheet waits until
 * that one is closed.
 */
export function invitesPush(input: {
  /** A secure page with a service worker, push and notifications; not an iPhone browser tab. */
  supported: boolean;
  permission: "default" | "granted" | "denied";
  /** The marker on this device: the sheet was already shown here. */
  shown: boolean;
  standalone: boolean;
  /** "Dozvole uređaja" was closed on this device. */
  setupClosed: boolean;
}): boolean {
  if (!input.supported || input.permission !== "default" || input.shown) return false;
  return !input.standalone || input.setupClosed;
}
