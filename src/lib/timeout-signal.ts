/**
 * A signal that aborts with `parent` or after `ms`, whichever comes first.
 * Built by hand because `AbortSignal.any` is missing before Safari 17.4 (iOS 16, iOS 17.0-17.3).
 * Call `clear` when the request settles or is dropped.
 */
export function timeoutSignal(
  parent: AbortSignal,
  ms: number,
): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const follow = () => controller.abort(parent.reason);
  if (parent.aborted) follow();
  else parent.addEventListener("abort", follow, { once: true });
  const timer = setTimeout(
    () => controller.abort(new DOMException("The operation timed out.", "TimeoutError")),
    ms,
  );
  return {
    signal: controller.signal,
    clear: () => {
      clearTimeout(timer);
      parent.removeEventListener("abort", follow);
    },
  };
}

/** Keep the deadline active until the caller has also read and validated the response body. */
export async function withRequestTimeout<T>(
  ms: number,
  request: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const timed = timeoutSignal(new AbortController().signal, ms);
  try {
    const result = await request(timed.signal);
    if (timed.signal.aborted) throw timed.signal.reason;
    return result;
  } finally {
    timed.clear();
  }
}
