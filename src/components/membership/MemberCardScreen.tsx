"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import {
  formatMemberNumber,
  memberCardTexts,
  memberTierNames,
  type OwnMemberCard,
} from "../../lib/member-card";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Row, RowGroup, rowStyles, ScreenBar } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { MemberCard, ProfileQr } from "./MemberCard";
import styles from "./member-card-screen.module.css";

/**
 * "Članska kartica" as in the Play app: the member's own card in the membership's metal, the QR
 * code that opens the public profile, sharing it and its visibility; below, the card's other side
 * and the facts printed on it. Nothing here orders a physical card or charges anything.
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

  const facts = [
    { label: memberCardTexts.name, value: card.name },
    { label: memberCardTexts.number, value: formatMemberNumber(card.memberNumber) },
    { label: memberCardTexts.since, value: String(card.sinceYear) },
  ];
  return (
    <div className={`${rowStyles.screen} ${styles.screen}`}>
      <ScreenBar
        title={t(memberCardTexts.open)}
        backHref="/nalog"
        backLabel={t("Moj profil")}
        largeTitle={false}
      />
      <h1 className={`${rowStyles.large} ${styles.title}`}>{t(memberCardTexts.open)}</h1>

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
          metal
          t={t}
        />
      </div>

      <button
        type="button"
        className={styles.qr}
        aria-label={t(memberCardTexts.showQr)}
        onClick={() => setQrOpen(true)}
      >
        <ProfileQr url={profileUrl} label={t(memberCardTexts.qrLabel)} rounded />
      </button>
      {card.profilePublic ? (
        <p className={styles.hint}>{t(memberCardTexts.lead)}</p>
      ) : (
        <p className={`${styles.hint} ${styles.warning}`}>
          {t(memberCardTexts.privateProfile)}{" "}
          <Link href="/nalog/vidljivost">{t(memberCardTexts.makePublic)}</Link>
        </p>
      )}

      <div className={`${rowStyles.actions} ${styles.actions}`}>
        <button type="button" className="button" onClick={share}>
          <Icon name="share" />
          {t(memberCardTexts.share)}
        </button>
        <Link href="/nalog/vidljivost" className="button">
          <Icon name="lock" />
          {t("Vidljivost")}
        </Link>
      </div>
      <p role="status" className={styles.status}>
        {status}
      </p>

      <div className={`${rowStyles.segment} ${styles.sides}`}>
        {(["front", "back"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={side === value}
            aria-controls={`${switchId}-card`}
            onClick={() => setSide(value)}
          >
            {t(value === "front" ? memberCardTexts.front : memberCardTexts.back)}
          </button>
        ))}
      </div>

      <RowGroup>
        {facts.map((fact) => (
          <Row key={fact.label} title={t(fact.label)} value={fact.value} />
        ))}
        <Row
          title={t(memberCardTexts.membership)}
          end={
            <span className={styles.pill} data-tier={card.tier}>
              {memberTierNames[card.tier]}
            </span>
          }
        />
      </RowGroup>

      <p className={rowStyles.footnote}>{t(memberCardTexts.digitalNote)}</p>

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
              rounded
            />
          )}
          <p>{t(memberCardTexts.backHint)}</p>
          <p className={styles.link}>{profileUrl}</p>
        </div>
      </Sheet>
    </div>
  );
}
