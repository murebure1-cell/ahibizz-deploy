"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { photoIsWide } from "../../lib/business-page";
import { sizedBusinessImage } from "../../lib/public-business";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { ScreenLayer, screenLayerStyles } from "../ui/ScreenLayer";
import { useHistoryLayer } from "../ui/useHistoryLayer";
import styles from "./business-photos.module.css";
import profileStyles from "./public-profile.module.css";

type Photo = { src: string; alt: string };

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

/**
 * The photos of a business page (prototype v5, .galerija, and the listing's photos as the model
 * draws them): they turn at the top of the page; a press on one opens the grid of all of them
 * as a screen of its own, and a press there shows one photo over the whole screen. Both layers
 * are steps in the history, so the phone's back closes the photo, then the grid.
 */
export function BusinessPhotos({ businessId, photos }: { businessId: string; photos: Photo[] }) {
  const t = useT();
  const total = photos.length;
  const [slide, setSlide] = useState(0);
  const [grid, showGrid, hideGrid] = useHistoryLayer("ahiPhotos", (value) =>
    record(value)?.businessId === businessId ? { businessId } : null,
  );
  const [photo, showPhoto, hidePhoto] = useHistoryLayer("ahiPhoto", (value) => {
    const stored = record(value);
    const index = stored?.index;
    return stored?.businessId === businessId &&
      typeof index === "number" &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < total
      ? { businessId, index }
      : null;
  });
  // The grid's images are asked for only once it has been opened.
  const [gridSeen, setGridSeen] = useState(false);
  useEffect(() => {
    if (grid) setGridSeen(true);
  }, [grid]);
  // The photo last shown stays on the stage while the viewer fades away.
  const lastIndex = useRef(0);
  if (photo) lastIndex.current = photo.index;
  const index = photo?.index ?? lastIndex.current;
  const [stageSeen, setStageSeen] = useState(false);
  useEffect(() => {
    if (photo) setStageSeen(true);
  }, [photo]);
  const stage = useRef<HTMLDivElement>(null);
  const heading = useId();
  const open = photo !== null;

  // Where the stage is heading while it still scrolls, so that two quick presses go two photos,
  // and the photo the stage itself last named by its scroll.
  const aim = useRef<number | null>(null);
  const scrolled = useRef<number | null>(null);
  if (!open) {
    aim.current = null;
    scrolled.current = null;
  }
  // Opening, and a step through the history, bring the asked photo onto the stage at once; a
  // photo the stage named by its own scroll is already there and is left alone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: stageSeen only tells that the slides are drawn.
  useEffect(() => {
    const track = stage.current;
    if (!open || !track || scrolled.current === index) return;
    track.children[index]?.scrollIntoView({
      behavior: "instant",
      inline: "start",
      block: "nearest",
    });
  }, [open, index, stageSeen]);

  function step(direction: number) {
    const next = (aim.current ?? index) + direction;
    if (!open || next < 0 || next >= total) return;
    aim.current = next;
    // The stage scrolls there (softly, unless less motion is asked); its scroll names the photo.
    stage.current?.children[next]?.scrollIntoView({ inline: "start", block: "nearest" });
  }

  const openFirst = () =>
    total > 1 ? showGrid({ businessId }) : showPhoto({ businessId, index: 0 });

  return (
    <>
      <section
        className={profileStyles.track}
        tabIndex={total > 1 ? 0 : undefined}
        aria-roledescription={total > 1 ? t("galerija") : undefined}
        aria-label={
          total > 1
            ? t("Fotografije: {i} od {n}. Povuci ili koristi strelice.", { i: slide + 1, n: total })
            : t("Fotografije")
        }
        onScroll={(event) => {
          const track = event.currentTarget;
          const shown = Math.round(Math.abs(track.scrollLeft) / Math.max(1, track.clientWidth));
          if (shown !== slide) setSlide(Math.min(total - 1, shown));
        }}
      >
        {photos.map((image, position) => (
          <button
            type="button"
            key={image.src}
            className={profileStyles.slide}
            // The row itself is the keyboard's stop while it turns; the button under the photos
            // opens them all. A single photo is its own stop.
            tabIndex={total > 1 ? -1 : 0}
            aria-haspopup="dialog"
            aria-label={
              total > 1
                ? `${t("Fotografija {number} od {total}", { number: position + 1, total })}. ${t("Prikaži sve fotografije")}`
                : t("Otvori fotografiju {number} od {total}", { number: 1, total: 1 })
            }
            onClick={openFirst}
          >
            <Image
              src={sizedBusinessImage(image.src, 960)}
              data-design={position === 0 ? "business-photo" : undefined}
              alt={t(image.alt)}
              fill
              sizes="(max-width: 760px) 100vw, 1160px"
              loading={position === 0 ? "eager" : "lazy"}
              fetchPriority={position === 0 ? "high" : undefined}
              unoptimized
            />
          </button>
        ))}
      </section>
      {total > 1 && (
        <button
          type="button"
          className={profileStyles.allPhotos}
          aria-haspopup="dialog"
          aria-label={t("Prikaži sve fotografije ({n})", { n: total })}
          onClick={() => showGrid({ businessId })}
        >
          <Icon name="grid" />
          <span className={profileStyles.allPhotosText} aria-hidden="true">
            {t("Prikaži sve fotografije")}
          </span>
          <bdi dir="ltr" className={profileStyles.allPhotosCount} aria-hidden="true">
            {slide + 1} / {total}
          </bdi>
        </button>
      )}

      <ScreenLayer open={grid !== null} onClose={hideGrid} labelledBy={heading}>
        <header className={screenLayerStyles.bar}>
          <button
            type="button"
            className={screenLayerStyles.round}
            aria-label={t("Nazad")}
            onClick={hideGrid}
          >
            <Icon name="chevron" className={screenLayerStyles.backIcon} />
          </button>
          <h2 id={heading}>{t("Sve fotografije")}</h2>
        </header>
        {gridSeen && (
          <ul className={styles.grid}>
            {photos.map((image, position) => {
              const wide = photoIsWide(position, total);
              return (
                <li key={image.src} data-wide={wide || undefined}>
                  <button
                    type="button"
                    className={styles.tile}
                    aria-haspopup="dialog"
                    aria-label={t("Otvori fotografiju {number} od {total}", {
                      number: position + 1,
                      total,
                    })}
                    onClick={() => showPhoto({ businessId, index: position })}
                  >
                    <Image
                      src={sizedBusinessImage(image.src, wide ? 960 : 480)}
                      alt={t(image.alt)}
                      fill
                      sizes={
                        wide ? "(max-width: 960px) 100vw, 960px" : "(max-width: 960px) 50vw, 480px"
                      }
                      loading={position < 3 ? "eager" : "lazy"}
                      unoptimized
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </ScreenLayer>

      <ScreenLayer
        open={open}
        onClose={hidePhoto}
        look="viewer"
        label={t("Galerija fotografija")}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          // The arrows follow the reading direction, as the photos do.
          const forward = document.documentElement.dir === "rtl" ? "ArrowLeft" : "ArrowRight";
          step(event.key === forward ? 1 : -1);
        }}
      >
        <header className={styles.viewerBar}>
          <button
            type="button"
            className={styles.viewerRound}
            aria-label={t("Zatvori galeriju")}
            onClick={hidePhoto}
          >
            <Icon name="close" />
          </button>
          {total > 1 && (
            <bdi dir="ltr" className={styles.viewerCount} aria-hidden="true">
              {index + 1} / {total}
            </bdi>
          )}
          <span className={styles.srOnly} aria-live="polite">
            {open && t("Fotografija {number} od {total}", { number: index + 1, total })}
          </span>
        </header>
        <div
          ref={stage}
          className={styles.stage}
          onScroll={(event) => {
            if (!open) return;
            const track = event.currentTarget;
            const shown = Math.min(
              total - 1,
              Math.round(Math.abs(track.scrollLeft) / Math.max(1, track.clientWidth)),
            );
            if (shown === aim.current) aim.current = null;
            scrolled.current = shown;
            if (shown !== index) showPhoto({ businessId, index: shown });
          }}
          // A finger on the stage takes over from a step that is still on its way.
          onPointerDown={() => {
            aim.current = null;
          }}
        >
          {stageSeen &&
            photos.map((image, position) => (
              <div
                key={image.src}
                className={styles.stageSlide}
                aria-hidden={position === index ? undefined : true}
              >
                <Image
                  src={image.src}
                  alt={t(image.alt)}
                  fill
                  sizes="100vw"
                  loading={Math.abs(position - index) <= 1 ? "eager" : "lazy"}
                  unoptimized
                />
              </div>
            ))}
        </div>
        {total > 1 && (
          <div className={styles.viewerControls}>
            <button
              type="button"
              className={styles.viewerRound}
              aria-label={t("Prethodna fotografija")}
              disabled={index === 0}
              onClick={() => step(-1)}
            >
              <Icon name="chevron" className={screenLayerStyles.backIcon} />
            </button>
            <button
              type="button"
              className={styles.viewerRound}
              aria-label={t("Sljedeća fotografija")}
              disabled={index === total - 1}
              onClick={() => step(1)}
            >
              <Icon name="chevron" />
            </button>
          </div>
        )}
      </ScreenLayer>
    </>
  );
}
