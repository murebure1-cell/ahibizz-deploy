"use client";

import { useRef } from "react";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { ScreenLayer } from "../ui/ScreenLayer";
import styles from "./messaging.module.css";

export type MessagePhoto = { src: string; alt: string; width: number; height: number };

/**
 * One photo of a conversation on the dark stage, whole. It is read from the same private
 * address as its small copy in the bubble: only the two people of the conversation get it.
 */
export function MessagePhotoViewer({
  photo,
  onClose,
}: {
  photo: MessagePhoto | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  // The photo last shown stays on the stage while the viewer fades away.
  const last = useRef(photo);
  if (photo) last.current = photo;
  const shown = photo ?? last.current;
  return (
    <ScreenLayer open={photo !== null} onClose={onClose} look="viewer" label={t("Fotografija")}>
      <header className={styles.photoBar}>
        <button
          type="button"
          className={styles.photoClose}
          aria-label={t("Zatvori fotografiju")}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      {shown && (
        // biome-ignore lint/performance/noImgElement: private to the conversation, never optimized or cached.
        <img
          className={styles.photoFull}
          src={shown.src}
          alt={shown.alt}
          width={shown.width}
          height={shown.height}
          decoding="async"
        />
      )}
    </ScreenLayer>
  );
}
