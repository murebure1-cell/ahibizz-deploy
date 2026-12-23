"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adminActorRequest, errorMessage, responseData } from "../../lib/admin-responses";

export type Resource<T> = {
  data: T | null;
  error: string;
  loading: boolean;
  reload: () => void;
};

/**
 * One owner-only read of the administration. A failed or malformed answer is an error on the
 * screen, never a zero: the reader throws, and the last good data is kept only until a reload.
 * `field` names the part of the answer that is read; null reads the whole answer.
 */
export function useAdminResource<T>(
  accountId: string,
  path: string | null,
  field: string | null,
  read: (value: unknown) => T,
): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [round, setRound] = useState(0);
  const reader = useRef(read);
  reader.current = read;
  const reload = useCallback(() => setRound((value) => value + 1), []);
  useEffect(() => {
    if (!path) return;
    void round;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    adminActorRequest(accountId)(path, { signal: controller.signal })
      .then(responseData)
      .then((body) => {
        if (controller.signal.aborted) return;
        try {
          setData(reader.current(field === null ? body : body[field]));
        } catch {
          setData(null);
          setError("Podaci nisu učitani. Pokušaj ponovo.");
        }
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setData(null);
        setError(errorMessage(failure));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [accountId, path, field, round]);
  return { data, error, loading, reload };
}

/** A fresh idempotency key for one prepared message, kept across retries of that message. */
export function requestKey(): string {
  return crypto.randomUUID();
}
