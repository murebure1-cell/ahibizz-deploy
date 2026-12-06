/** Where this device remembers that notifications were switched on by themselves once. */
export const pushAutoKey = "ahibizz.push-auto.v1";

/**
 * Whether notifications are switched on without a press (the owner, 2026-12-06): in the
 * installed app only, once per device, when the person is signed in and the device can take
 * them. The device's own question ("Allow notifications?") still comes from the system; no page
 * can answer it. After that one time the choice is the person's: switched off stays off.
 */
export function switchesPushOn(input: {
  standalone: boolean;
  ready: boolean;
  enabled: boolean;
  tried: boolean;
}): boolean {
  return input.standalone && input.ready && !input.enabled && !input.tried;
}
