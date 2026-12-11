"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { memberCardTexts, type OwnMemberCard } from "../../lib/member-card";
import { SubScreen } from "../account/SubScreen";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { MemberCard, ProfileQr } from "./MemberCard";
import styles from "./member-card-screen.module.css";

/**
 * "Moja članska kartica" (board "Članske kartice", phone screen): the member's own card for the
 * package the account holds, front or back, the facts printed on it, a large QR code and a way to
 * share the public profile it leads to. Nothing here orders a physical card or charges anything.
 */
export function MemberCardScreen({
  card,
  profileUrl,
}: {
  card: OwnMemberCard;
  profileUrl: string;
}) {
  const t = useT();
  const toast = useToast();
  const [side, setSide] = useState<"front" | "back">("front");
  const [qrOpen, setQrOpen] = useState(false);
  const [status, setStatus] = useState("");
  const switchId = useId();
  useEffect(() => {
    if (!status) return;
    const timeout = window.setTimeout(() => setStatus(""), 6000);
    return () => window.clearTimeout(timeout);
  }, [status]);

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: card.name, url: profileUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(profileUrl);
      setStatus("");
      toast(t("Link je kopiran."));
    } catch {
      // Copying was refused too: the link is shown to copy by hand.
      setStatus(profileUrl);
    }
  }

  return (
    // The fifth version's frame (prototype "kartica"): the way back, the large title, the lead.
    <SubScreen
      title={t(memberCardTexts.title)}
      intro={t(memberCardTexts.lead)}
      backHref="/nalog"
      hidesTabBar={false}
    >
      <div className={styles.screen}>
        <div className={styles.stage} id={`${switchId}-card`}>
          <MemberCard
            key={side}
            className={styles.card}
            tier={card.tier}
            name={card.name}
            memberNumber={card.memberNumber}
            sinceYear={card.sinceYear}
            profileUrl={profileUrl}
            side={side}
            size="lg"
            t={t}
          />
        </div>

        <div className={styles.switch}>
          {(["front", "back"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={side === value}
              aria-controls={`${switchId}-card`}
              className={styles.switchOption}
              onClick={() => setSide(value)}
            >
              {t(value === "front" ? memberCardTexts.front : memberCardTexts.back)}
            </button>
          ))}
        </div>

        <div className={styles.actions}>
          {/* As drawn: the QR as the outline button, sharing as the ink one. */}
          <button
            type="button"
            className={`button ${styles.secondary}`}
            onClick={() => setQrOpen(true)}
          >
            {t(memberCardTexts.showQr)}
          </button>
          <button type="button" className={`button ${styles.ink}`} onClick={share}>
            {t(memberCardTexts.share)}
          </button>
        </div>
        <p role="status" className={styles.status}>
          {status}
        </p>

        {!card.profilePublic && (
          <p className={styles.warning}>
            <Icon name="eye" />
            <span>
              {t(memberCardTexts.privateProfile)}{" "}
              <Link href="/nalog/vidljivost">{t(memberCardTexts.makePublic)}</Link>
            </span>
          </p>
        )}
        <p className={styles.note}>{t(memberCardTexts.digitalNote)}</p>

        <Sheet
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          title={t(memberCardTexts.showQr)}
          closeLabel={t(memberCardTexts.close)}
        >
          <div className={styles.qrSheet}>
            {qrOpen && (
              <ProfileQr
                className={styles.bigQr}
                url={profileUrl}
                label={t(memberCardTexts.qrLabel)}
              />
            )}
            <p>{t(memberCardTexts.backHint)}</p>
            <p className={styles.link}>{profileUrl}</p>
          </div>
        </Sheet>
      </div>
    </SubScreen>
  );
}
