"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { reelsLeftLine } from "../../lib/own-businesses";
import { type ReelAllowance, readReelAllowance } from "../../lib/reel-allowance";
import { type ManagedReel, reelMedia } from "../../lib/reels";
import { useT } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { phFullPlay } from "../ph-full-icons";
import { reelStatusNames } from "../reels/reel-status";
import { Ph } from "../ui/Panel";
import styles from "./owner-profile.module.css";

/** "Reels" on an owner's profile: the own posters and where they stand; the rest is on their page. */
export function ReelsTab({ accountId }: { accountId: string }) {
  const t = useT();
  const [list, setList] = useState<{
    reels: ManagedReel[];
    allowance: ReelAllowance | null;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/reels/mine", {
      cache: "no-store",
      signal: controller.signal,
      headers: { "X-AhiBizz-Account-ID": accountId },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`reels_${response.status}`);
        const body = await response.json();
        if (!controller.signal.aborted)
          setList({ reels: body.reels, allowance: readReelAllowance(body.allowance) });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [accountId]);
  if (!list && !failed) return <LoadingSkeleton label={t("Učitavanje…")} />;
  return (
    <section className={styles.reels}>
      <header>
        <h2>{t("Moji reels")}</h2>
        <Link href={accountShortcuts.manageReels} prefetch={false}>
          {t("Uredi")}
        </Link>
      </header>
      {list?.allowance && <p>{reelsLeftLine(t, list.allowance)}</p>}
      {failed && (
        <p role="alert">
          {t("Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </p>
      )}
      {list && list.reels.length > 0 && (
        <ul>
          {list.reels.map((reel) => (
            <li key={reel.id}>
              <Link
                href={
                  reel.status === "published" ? `/reels/${reel.id}` : accountShortcuts.manageReels
                }
                prefetch={false}
              >
                {reel.hasPoster ? (
                  // biome-ignore lint/performance/noImgElement: the private poster of the own reel.
                  <img src={reelMedia(reel.id, "poster", true)} alt="" loading="lazy" />
                ) : (
                  <Ph icon={phFullPlay} size={30} className={styles.noPhoto} />
                )}
                <strong dir="auto">{reel.title}</strong>
                <em data-live={reel.status === "published" || undefined}>
                  {t(reelStatusNames[reel.status])}
                </em>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href={accountShortcuts.manageReels} prefetch={false} className={styles.newReel}>
        <Ph icon={phFullPlay} size={20} />
        {t("Objavi reel")}
      </Link>
    </section>
  );
}
