import { MessagingRequestError } from "./messaging-client";

export function messagingAccessDenied(failure: unknown): boolean {
  return (
    failure instanceof MessagingRequestError && (failure.status === 401 || failure.status === 403)
  );
}

/**
 * A later rejection cannot prove that an earlier request did not commit, with two exceptions:
 * the server reads the same key's receipt before it checks a block or looks for the picture of
 * the message, so a block or a missing picture on a same-key replay proves that nothing was
 * written.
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
    (failure.code === "MESSAGING_BLOCKED" || failure.code === "MESSAGE_IMAGE_UNAVAILABLE")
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
