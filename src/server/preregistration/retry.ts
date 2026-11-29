/**
 * Runs a short write again when it fails: for a step that must not be lost once something that
 * cannot be taken back has happened (an e-mail has gone out and has to be recorded as sent).
 * The last failure is thrown as it is.
 */
export async function retried<T>(
  operation: () => Promise<T>,
  attempts = 3,
  restMilliseconds = 250,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, restMilliseconds * attempt));
    }
  }
}
