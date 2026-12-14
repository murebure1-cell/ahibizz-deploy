import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { deviceSetupKey, invitesPush, pushInviteKey } from "../src/lib/push-invite";

const ready = {
  supported: true,
  permission: "default",
  shown: false,
  standalone: false,
  setupClosed: false,
} as const;

test("the invitation to notifications comes once, only where the device has not been asked", () => {
  assert.equal(invitesPush(ready), true);
  // Shown once on this device: never again, whatever the person answered.
  assert.equal(invitesPush({ ...ready, shown: true }), false);
  // The person already answered the device's own question, either way.
  assert.equal(invitesPush({ ...ready, permission: "denied" }), false);
  assert.equal(invitesPush({ ...ready, permission: "granted" }), false);
  // A device that cannot take notifications is never asked.
  assert.equal(invitesPush({ ...ready, supported: false }), false);
});

test("in the installed app the invitation waits for 'Dozvole uređaja' to be closed", () => {
  assert.equal(invitesPush({ ...ready, standalone: true }), false);
  assert.equal(invitesPush({ ...ready, standalone: true, setupClosed: true }), true);
});

test("the sheet writes its marker when it shows and keeps the switch in Postavke", () => {
  const source = readFileSync("src/components/pwa/NotificationInvite.tsx", "utf8");
  // Marked as shown before it opens, so a refusal or a closed sheet is never followed by another.
  assert.match(source, /localStorage\.setItem\(pushInviteKey/);
  assert.ok(source.indexOf("setItem(pushInviteKey") < source.indexOf("setOpen(true)"));
  // The device's question comes only from the person's own press, never by itself.
  assert.match(source, /onClick=\{\(\) => void enable\(\)\}/);
  assert.equal(pushInviteKey, "ahibizz.push-invite.v1");
  // The same marker the installed app's "Dozvole uređaja" writes.
  assert.match(
    readFileSync("src/components/pwa/AppPermissions.tsx", "utf8"),
    new RegExp(`dismissedKey = "${deviceSetupKey.replaceAll(".", "\\.")}"`),
  );
});
