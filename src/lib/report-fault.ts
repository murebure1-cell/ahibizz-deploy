/** Tells the server that a screen broke in the browser (POST /api/report). Nothing waits for it. */
export function reportFault(error: unknown) {
  const { digest, name, message } = (error ?? {}) as Record<string, unknown>;
  // A digest means the server broke while drawing the page, and it has recorded that itself.
  if (digest) return;
  void fetch("/api/report", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "web",
      place: window.location.pathname,
      name: String(name ?? ""),
      message: String(message ?? "").slice(0, 300),
    }),
  }).catch(() => {});
}
