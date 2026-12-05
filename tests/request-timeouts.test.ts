import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createModerationAdminApi } from "../src/lib/moderation";
import { withRequestTimeout } from "../src/lib/timeout-signal";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("screens that once spun forever give up in time and offer a new try", () => {
  const inbox = read("components/messaging/MessagingInbox.tsx");
  assert.match(inbox, /const messagingReadTimeoutMs = 15_000;/);
  assert.equal(
    inbox.match(/timeoutSignal\(controller\.signal, messagingReadTimeoutMs\)/g)?.length,
    2,
  );
  assert.match(inbox, /listFailed && !requiresLogin/);
  assert.match(inbox, /void loadList\(inbox, page\);/);

  const preregistrations = read("components/admin/PreregistrationImport.tsx");
  assert.match(preregistrations, /const checkTimeoutMs = 30_000;/);
  assert.match(
    preregistrations,
    /timeoutSignal\(new AbortController\(\)\.signal, checkTimeoutMs\)/,
  );
  assert.match(preregistrations, /onClick=\{\(\) => void choose\(checkAgain\)\}/);

  const inspectors = read("components/moderation/Inspectors.tsx");
  assert.match(inspectors, /const requestTimeoutMs = 15_000;/);
  assert.equal(inspectors.match(/withRequestTimeout\(requestTimeoutMs,/g)?.length, 2);
  assert.match(inspectors, /saveFailed\s*\?\s*t\("Pokušaj ponovo"\)/);
});

test("an inspector save times out when the headers arrive but the response body stalls", async () => {
  const api = createModerationAdminApi(async (_url, init) => {
    const signal = init?.signal;
    assert.ok(signal);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        signal.addEventListener("abort", () => controller.error(signal.reason), { once: true });
      },
    });
    return new Response(body);
  });
  await assert.rejects(
    withRequestTimeout(20, (signal) => api.markInspector("inspector", ["Tuzla"], "owner", signal)),
    { name: "TimeoutError" },
  );
});

test("a saved review is never reported as failed when only the new view is missing", () => {
  const source = read("components/reviews/BusinessReviews.tsx");
  const submit = source.slice(
    source.indexOf("async function submit("),
    source.indexOf("async function more("),
  );
  const saved = submit.indexOf('t("Recenzija je sačuvana.")');
  const reload = submit.indexOf("api.list(businessId), api.own(businessId)");
  assert.ok(saved > 0 && reload > saved, "the person is told before the view is read again");
  // The reload's own failure only asks to refresh; it never offers to send again.
  const after = submit.slice(reload);
  assert.match(after, /Osvježi za novi prikaz/);
  assert.doesNotMatch(after, /setPending\(command\)/);
});

test("animated numbers are read once, as the final value", () => {
  for (const file of ["components/admin/admin-motion.tsx", "components/ui/CountUp.tsx"]) {
    const source = read(file);
    assert.match(source, /aria-hidden="true"/, file);
    assert.match(source, /className=\{styles\.(srOnly|hidden)\}/, file);
  }
});
