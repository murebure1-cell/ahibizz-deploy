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

  const facts = [
    { label: memberCardTexts.name, value: card.name },
    { label: memberCardTexts.number, value: formatMemberNumber(card.memberNumber) },
    { label: memberCardTexts.since, value: String(card.sinceYear) },
  ];
  return (
    <div className={styles.screen}>
      <header className={styles.bar}>
        <Link href="/nalog" className={styles.back} aria-label={t("Nazad")} prefetch={false}>
          <Icon name="chevron" />
        </Link>
        <span className={styles.heading}>
          <h1>{t(memberCardTexts.title)}</h1>
          <span>{t(memberCardTexts.lead)}</span>
        </span>
      </header>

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

      <dl className={styles.facts}>
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt>{t(fact.label)}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
        <div>
          <dt>{t(memberCardTexts.membership)}</dt>
          <dd>
            <span className={styles.pill} data-tier={card.tier}>
              {memberTierNames[card.tier]}
            </span>
          </dd>
        </div>
      </dl>

      <div className={styles.actions}>
        <button type="button" className="button button-primary" onClick={() => setQrOpen(true)}>
          <Icon name="qr" />
          {t(memberCardTexts.showQr)}
        </button>
        <button type="button" className={`button ${styles.secondary}`} onClick={share}>
          <Icon name="share" />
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
      <p className={styles.note}>
        <Icon name="info" />
        <span>{t(memberCardTexts.digitalNote)}</span>
      </p>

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
  );
}
