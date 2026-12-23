"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { adminBusinessPath } from "../../lib/admin-navigation";
import { type ManagedReel, reelDuration, reelMedia, reelTimeLeft } from "../../lib/reels";
import { PanelSection, panel } from "../ui/Panel";
import { useAdminShell } from "./AdminShell";
import styles from "./content-admin.module.css";

type Action = "approve" | "reject" | "remove";
const said: Record<Action, string> = {
  approve: "Reel je objavljen.",
  reject: "Reel je vraćen vlasniku s razlogom.",
  remove: "Reel je uklonjen, a snimak i naslovnica su obrisani.",
};
const problems: Record<string, string> = {
  REEL_INPUT: "Upiši razlog, najviše 600 znakova.",
  REEL_CHANGED: "Stanje reela se promijenilo. Osvježi stranicu.",
  REEL_NOT_FOUND: "Reel ili djelatnost više nije dostupna. Osvježi stranicu.",
  REEL_BUSINESS_HIDDEN: "Djelatnost mora biti javno objavljena prije odobravanja reela.",
  AUTHENTICATION_REQUIRED: "Prijavi se ponovo.",
  ACCOUNT_IDENTITY_CHANGED: "Nalog je promijenjen. Osvježi stranicu.",
};
const failed = "Odluka nije sačuvana. Pokušaj ponovo.";

/** Reels that wait for a decision, and those that are public now and can be taken down. */
export function AdminReels({
  accountId,
  reels,
  live,
  whole,
}: {
  accountId: string;
  reels: ManagedReel[];
  live: ManagedReel[];
  /** The page holds everything that waits, so its number is the real one. */
  whole: boolean;
}) {
  const router = useRouter();
  const { refresh } = useAdminShell();
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState("");
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  /** Decided here: shown where it belongs before the refreshed lists arrive. */
  const [decided, setDecided] = useState<Readonly<Record<string, Action>>>({});

  async function decide(reel: ManagedReel, action: Action, reason?: string) {
    setBusy(true);
    setNotice("");
    setProblem(null);
    try {
      const response = await fetch(`/api/reels/moderation/${reel.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
        body: JSON.stringify(reason === undefined ? { action } : { action, reason }),
      });
      if (response.ok) {
        setDecided((all) => ({ ...all, [reel.id]: action }));
        setNotice(said[action]);
        refresh();
      } else {
        const { code } = await response.json().catch(() => ({}));
        setProblem({ id: reel.id, text: problems[code] ?? failed });
      }
    } catch {
      setProblem({ id: reel.id, text: failed });
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  const waiting = reels.filter((reel) => !decided[reel.id]);
  const published = [
    ...reels.filter(
      (reel) => decided[reel.id] === "approve" && !live.some((item) => item.id === reel.id),
    ),
    ...live.filter((reel) => decided[reel.id] !== "remove"),
  ];
  const wrong = (reel: ManagedReel) =>
    problem?.id === reel.id && (
      <p className={panel.error} role="alert">
        {problem.text}
      </p>
    );
  return (
    <>
      {notice && (
        <p className={panel.done} role="status">
          {notice}
        </p>
      )}
      <PanelSection title="Čekaju pregled" count={whole ? waiting.length : null}>
        {waiting.length > 0 ? (
          <div className={styles.cards}>
            {waiting.map((reel) => (
              <article key={reel.id} id={`reel-${reel.id}`} className={panel.card}>
                <About reel={reel}>
                  {reel.durationMs !== null && ` · ${reelDuration(reel.durationMs)}`}
                </About>
                {opened === reel.id && (
                  // biome-ignore lint/a11y/useMediaCaption: the author's own captions are in the video and its description.
                  <video
                    className={styles.video}
                    controls
                    playsInline
                    preload="none"
                    src={reelMedia(reel.id, "video", true)}
                    poster={reel.hasPoster ? reelMedia(reel.id, "poster", true) : undefined}
                    aria-label={reel.title}
                  />
                )}
                <div className={styles.actions}>
                  {opened === reel.id ? (
                    <>
                      <button
                        type="button"
                        className={panel.main}
                        disabled={busy}
                        onClick={() => void decide(reel, "approve")}
                      >
                        Odobri i objavi
                      </button>
                      <button type="button" className={panel.quiet} onClick={() => setOpened("")}>
                        Zatvori snimak
                      </button>
                    </>
                  ) : (
                    // Approved only after the video was opened.
                    <button type="button" className={panel.main} onClick={() => setOpened(reel.id)}>
                      Pogledaj i odobri
                    </button>
                  )}
                </div>
                <WithReason
                  label="Razlog vraćanja, vidi ga vlasnik"
                  button="Vrati vlasniku"
                  disabled={busy}
                  onSend={(reason) => void decide(reel, "reject", reason)}
                />
                {wrong(reel)}
              </article>
            ))}
          </div>
        ) : (
          <div className={panel.list}>
            <p className={panel.empty}>Nijedan reel ne čeka pregled.</p>
          </div>
        )}
      </PanelSection>
      <PanelSection title="Objavljeno sada" count={published.length}>
        {published.length > 0 ? (
          <div className={styles.cards}>
            {published.map((reel) => (
              <article key={reel.id} id={`uzivo-${reel.id}`} className={panel.card}>
                <About
                  reel={reel}
                  end={
                    <Link href={`/reels/${reel.id}`} prefetch={false} className={panel.link}>
                      Otvori
                    </Link>
                  }
                >
                  {reel.expiresAt && ` · ${reelTimeLeft(reel.expiresAt)}`}
                </About>
                <WithReason
                  label="Razlog uklanjanja, vidi ga vlasnik"
                  button="Ukloni reel"
                  danger
                  disabled={busy}
                  onSend={(reason) => void decide(reel, "remove", reason)}
                />
                {wrong(reel)}
              </article>
            ))}
          </div>
        ) : (
          <div className={panel.list}>
            <p className={panel.empty}>Trenutno nema objavljenih reelova.</p>
          </div>
        )}
      </PanelSection>
    </>
  );
}

function About({
  reel,
  end,
  children,
}: {
  reel: ManagedReel;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div className={styles.about}>
        {reel.hasPoster && (
          // biome-ignore lint/performance/noImgElement: the private cover, read with the administrator's session.
          <img
            className={styles.cover}
            src={reelMedia(reel.id, "poster", true)}
            alt=""
            loading="lazy"
          />
        )}
        <div>
          <h3 dir="auto">{reel.title}</h3>
          <p>
            <Link
              href={adminBusinessPath(reel.businessId)}
              prefetch={false}
              className={panel.inline}
            >
              <bdi>{reel.businessTitle}</bdi>
            </Link>
            {children}
          </p>
        </div>
        {end}
      </div>
      {reel.caption && (
        <p className={styles.words} dir="auto">
          {reel.caption}
        </p>
      )}
    </>
  );
}

function WithReason({
  label,
  button,
  danger,
  disabled,
  onSend,
}: {
  label: string;
  button: string;
  danger?: boolean;
  disabled: boolean;
  onSend: (reason: string) => void;
}) {
  return (
    <form
      className={styles.actions}
      onSubmit={(event) => {
        event.preventDefault();
        onSend(String(new FormData(event.currentTarget).get("reason") ?? "").trim());
      }}
    >
      <label className={panel.field}>
        <span>{label}</span>
        <input className={panel.input} name="reason" maxLength={600} required />
      </label>
      <button type="submit" className={danger ? panel.danger : panel.quiet} disabled={disabled}>
        {button}
      </button>
    </form>
  );
}
