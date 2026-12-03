/**
 * Whether an in-app navigation is under way, shared between NavigationProgress (which knows) and
 * the header logo (which shows it with the loading light, LogoAnimStanja, and wakes its full stop
 * as Dot, lib/logo-dot.ts). A tiny store, so the two need no common parent and nothing
 * re-renders when the value does not change.
 */
let pending = false;
const listeners = new Set<() => void>();

export function navigationPending() {
  return pending;
}

export function setNavigationPending(value: boolean) {
  if (pending === value) return;
  pending = value;
  for (const listener of listeners) listener();
}

export function subscribeNavigationPending(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
