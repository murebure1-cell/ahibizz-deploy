"use client";

import { useEffect, useId, useMemo } from "react";
import { moderationLimits } from "../../lib/moderation";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./moderation.module.css";

const accepted = "image/jpeg,image/png,image/webp";
const maxBytes = 4 * 1024 * 1024;

/** A photo chosen on this device, with the slot it goes to. */
export type PickedPhoto = { slot: number; file: File };

/** The first free slot from 1 to 4, or null when all four are taken. */
export function freeSlot(taken: readonly number[]): number | null {
  for (let slot = 1; slot <= moderationLimits.images; slot += 1)
    if (!taken.includes(slot)) return slot;
  return null;
}

/**
 * Evidence as drawn: up to four photos in a row and a tile to add one. Photos already stored are
 * shown by `storedUrl` (or as a numbered tile when they cannot be shown here); photos picked on
 * this device are previewed from the device until they are sent. Only JPEG, PNG and WebP up to
 * 4 MB are taken; the server makes them WebP.
 */
export function PhotoPicker({
  stored = [],
  storedUrl,
  picked,
  onPick,
  onRemove,
  disabled = false,
  onRefused,
}: {
  stored?: number[];
  storedUrl?: (slot: number) => string;
  picked: PickedPhoto[];
  onPick?: (photo: PickedPhoto) => void;
  /** Removes a picked photo, or a stored one when the screen allows it. */
  onRemove?: (slot: number, stored: boolean) => void;
  disabled?: boolean;
  onRefused?: () => void;
}) {
  const t = useT();
  const input = useId();
  const previews = useMemo(
    () => picked.map((photo) => ({ slot: photo.slot, url: URL.createObjectURL(photo.file) })),
    [picked],
  );
  useEffect(
    () => () => {
      for (const preview of previews) URL.revokeObjectURL(preview.url);
    },
    [previews],
  );
  const taken = [...stored, ...picked.map((photo) => photo.slot)];
  const next = freeSlot(taken);
  return (
    <div className={styles.photos}>
      {stored.map((slot) => (
        <div key={`stored-${slot}`} className={styles.photo}>
          {storedUrl ? (
            // biome-ignore lint/performance/noImgElement: a private, uncached evidence photo
            <img src={storedUrl(slot)} alt={t("Fotografija {count}", { count: slot })} />
          ) : (
            <span>{t("Fotografija {count}", { count: slot })}</span>
          )}
          {onRemove && !disabled && (
            <button
              type="button"
              aria-label={t("Ukloni fotografiju {count}", { count: slot })}
              onClick={() => onRemove(slot, true)}
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      ))}
      {previews.map((preview) => (
        <div key={`picked-${preview.slot}`} className={styles.photo}>
          {/* biome-ignore lint/performance/noImgElement: a preview from this device */}
          <img src={preview.url} alt={t("Fotografija {count}", { count: preview.slot })} />
          {onRemove && !disabled && (
            <button
              type="button"
              aria-label={t("Ukloni fotografiju {count}", { count: preview.slot })}
              onClick={() => onRemove(preview.slot, false)}
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      ))}
      {onPick && next !== null && !disabled && (
        <label className={styles.addPhoto} htmlFor={input}>
          <Icon name="plus" aria-hidden="true" />
          <span aria-hidden="true">{t("Dodaj sliku")}</span>
          <input
            id={input}
            type="file"
            accept={accepted}
            aria-label={t("Dodaj fotografiju")}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (!accepted.split(",").includes(file.type) || file.size > maxBytes) {
                onRefused?.();
                return;
              }
              onPick({ slot: next, file });
            }}
          />
        </label>
      )}
    </div>
  );
}
