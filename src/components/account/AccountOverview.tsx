"use client";

import { type ReactNode, useEffect, useState } from "react";
import { type AccountOverviewFacts, readOverview } from "../../lib/account-overview";
import type { AccountSection } from "../../lib/account-return";
import type { PersonalProfile } from "../../lib/people";
import { readPersonalProfile } from "../../lib/people-client";
import { useI18n } from "../i18n/LocaleProvider";
import { ProfileHome } from "./ProfileHome";
import screen from "./screen.module.css";

function useAccountRead<T>(
  path: string,
  expectedId: string,
  active: boolean,
  read: (body: unknown, id: string) => T,
) {
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: explicit retries repeat the same authenticated read.
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setError(false);
    async function load() {
      try {
        const response = await fetch(path, {
          cache: "no-store",
          credentials: "same-origin",
          redirect: "error",
          mode: "same-origin",
          headers: { "X-AhiBizz-Account-ID": expectedId },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Unavailable");
        const next = read(await response.json(), expectedId);
        if (!controller.signal.aborted) setResult(next);
      } catch {
        if (!controller.signal.aborted) {
          setResult(null);
          setError(true);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [expectedId, active, path, read, refresh]);
  return { result, error, retry: () => setRefresh((value) => value + 1) };
}

/** The signed-in person's own profile; a profile of any other account is refused. */
function readOwnProfile(body: unknown, expectedId: string): PersonalProfile {
  if (!body || typeof body !== "object" || !("profile" in body))
    throw new Error("Invalid personal profile");
  const profile = readPersonalProfile(body.profile);
  if (profile.id !== expectedId) throw new Error("Invalid personal profile");
  return profile;
}

function ReadError({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  return (
    <p role="status" className={screen.failure}>
      {t("Podaci trenutno nisu dostupni.")}{" "}
      <button type="button" className={screen.textButton} onClick={retry}>
        {t("Pokušaj ponovo")}
      </button>
    </p>
  );
}

export function AccountOverview({
  accountId,
  name,
  administrator = false,
  inspector = false,
  profile,
  active,
  onSection,
  onAddBusiness,
  onProfile,
  onLogout,
  leaving = false,
}: {
  accountId: string;
  name: string;
  administrator?: boolean;
  /** The mark "Inspektor", read by the server with the account. */
  inspector?: boolean;
  /** The profile the account area already holds, for example after an edit in its own pane. */
  profile?: PersonalProfile | null;
  active: boolean;
  onSection: (section: AccountSection) => void;
  onAddBusiness: () => void;
  onProfile?: (profile: PersonalProfile) => void;
  onLogout: () => void;
  leaving?: boolean;
}) {
  const { result, error, retry } = useAccountRead(
    "/api/account/overview",
    accountId,
    active,
    readOverview,
  );
  const own = useAccountRead("/api/people/me", accountId, active && !profile, readOwnProfile);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the parent callback is not part of the read.
  useEffect(() => {
    if (own.result) onProfile?.(own.result);
  }, [own.result]);
  return (
    <AccountSummary
      facts={result}
      name={name}
      administrator={administrator}
      inspector={inspector && !administrator}
      profile={profile ?? own.result}
      onSection={onSection}
      onAddBusiness={onAddBusiness}
      onLogout={onLogout}
      leaving={leaving}
      error={error ? <ReadError retry={retry} /> : null}
    />
  );
}

/**
 * "Profil", the first screen of the account: who the person is, the membership and businesses,
 * and the places of the account (ProfileHome). The design simulator draws it with fixture facts.
 */
export function AccountSummary({
  facts,
  name,
  administrator = false,
  inspector = false,
  profile,
  onSection,
  onAddBusiness,
  onLogout = () => {},
  leaving = false,
  error,
}: {
  facts: AccountOverviewFacts | null;
  name: string;
  administrator?: boolean;
  /** The account carries the mark "Inspektor": its tasks get a row. */
  inspector?: boolean;
  profile?: PersonalProfile | null;
  onSection: (section: AccountSection) => void;
  onAddBusiness: () => void;
  onLogout?: () => void;
  leaving?: boolean;
  error?: ReactNode;
}) {
  return (
    <ProfileHome
      facts={facts}
      name={name}
      administrator={administrator}
      inspector={inspector}
      profile={profile ?? null}
      onSection={onSection}
      onAddBusiness={onAddBusiness}
      onLogout={onLogout}
      leaving={leaving}
      error={error}
    />
  );
}
