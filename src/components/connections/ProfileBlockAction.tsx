"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type BlockState, blockRequestMessage, blocksRequest } from "../../lib/account-blocks";
import { useT } from "../i18n/LocaleProvider";

export type ProfileBlock = {
  /** The block between the viewer and this person, once read; null before that or for a guest. */
  state: BlockState | null;
  busy: boolean;
  error: string;
  /** Blocks or unblocks; true when the server confirmed the change. */
  change(): Promise<boolean>;
  /** Reads the block again, after an error. */
  retry(): void;
};

/**
 * Whether the viewer has blocked this person (and whether they may write to each other), for the
 * person's profile: the options sheet blocks and unblocks with it, and the profile hides "Poruka"
 * when contact is not possible. `accountId` null reads nothing (a guest, a preview, one's own
 * profile).
 */
export function useProfileBlock({
  accountId,
  personId,
  onContact,
}: {
  accountId: string | null;
  personId: string;
  onContact(value: BlockState): void;
}): ProfileBlock {
  const t = useT();
  const [state, setState] = useState<BlockState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | null>(null);
  const path = `/${encodeURIComponent(personId)}`;
  const read = useCallback(async () => {
    running.current?.abort();
    if (!accountId) {
      setState(null);
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    try {
      const value = await blocksRequest<BlockState>(accountId, path, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setError("");
      setState(value);
      onContact(value);
    } catch (failure) {
      if (!controller.signal.aborted) setError(t(blockRequestMessage(failure)));
    }
  }, [accountId, path, onContact, t]);
  useEffect(() => {
    void read();
    return () => running.current?.abort();
  }, [read]);

  async function change() {
    if (!accountId || !state || busy) return false;
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError("");
    try {
      const next = await blocksRequest<BlockState>(accountId, path, {
        method: "PATCH",
        body: JSON.stringify({ blocked: !state.blockedByMe, expectedVersion: state.version }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return false;
      setState(next);
      onContact(next);
      return true;
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(t(blockRequestMessage(failure)));
        void read();
      }
      return false;
    } finally {
      if (!controller.signal.aborted || running.current !== controller) setBusy(false);
    }
  }
  return {
    state,
    busy,
    error,
    change,
    retry: () => {
      setError("");
      void read();
    },
  };
}
