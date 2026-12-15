import { MessagingRequestError } from "./messaging-client";

export function messagingAccessDenied(failure: unknown): boolean {
  return (
    failure instanceof MessagingRequestError && (failure.status === 401 || failure.status === 403)
  );
}

/**
 * A later rejection cannot prove that an earlier request did not commit, with one exception:
 * the server reads the same key's receipt before it checks a block, so a block on a same-key
 * replay proves that nothing was written.
 */
export function messagingCommandNeedsRecovery(
  command: { uncertain?: boolean; receipt?: unknown },
  failure: unknown,
): boolean {
  if (command.receipt) return true;
  if (
    command.uncertain &&
    failure instanceof MessagingRequestError &&
    failure.status === 409 &&
    failure.code === "MESSAGING_BLOCKED"
  )
    return false;
  if (command.uncertain) return true;
  return !(
    failure instanceof MessagingRequestError &&
    failure.status >= 400 &&
    failure.status < 500 &&
    failure.status !== 408
  );
}
