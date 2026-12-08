"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type BusinessLogoSurface,
  isCurrentBusinessLogoImage,
  readBusinessLogoSurface,
} from "../../lib/business-logo";
import { sizedBusinessImage } from "../../lib/public-business";
import { AhiMark } from "../AhiMark";
import styles from "./business-logo.module.css";

type LogoResult = { source: string; surface: BusinessLogoSurface };

export function BusinessLogo({
  src,
  alt,
  monogram,
  sizes = "72px",
  priority = false,
}: {
  src?: string;
  alt: string;
  monogram?: string;
  sizes?: string;
  /** Load immediately when the logo is visible on first paint (e.g. a profile header). */
  priority?: boolean;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  // Identical server/client initial output prevents a cached logo causing hydration mismatch.
  const [result, setResult] = useState<LogoResult | null>(null);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const surface = result && result.source === src ? result.surface : null;
  const imageSource = failedSource !== src && surface !== "empty" ? src : undefined;

  const inspect = useCallback(
    (image: HTMLImageElement) => {
      if (!src || imageRef.current !== image || !image.complete || !image.naturalWidth) return;
      const sampled = readBusinessLogoSurface(image, src);
      if (sampled === null) return;
      setResult({ source: src, surface: sampled });
    },
    [src],
  );

  useEffect(() => {
    const image = imageRef.current;
    if (image) inspect(image);
  }, [inspect]);

  return (
    <span
      className={styles.surface}
      data-logo-surface={imageSource ? (surface ?? "neutral") : "dark"}
      data-logo-state={!src ? "missing" : failedSource === src ? "error" : (surface ?? "pending")}
    >
      {imageSource ? (
        <Image
          key={imageSource}
          ref={imageRef}
          src={sizedBusinessImage(imageSource, 160)}
          alt={alt}
          fill
          sizes={sizes}
          unoptimized
          {...(priority ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
          onLoad={(event) => inspect(event.currentTarget)}
          onError={(event) => {
            if (
              imageRef.current === event.currentTarget &&
              isCurrentBusinessLogoImage(event.currentTarget, imageSource)
            )
              setFailedSource(imageSource);
          }}
        />
      ) : monogram ? (
        alt ? (
          <span className={styles.monogram} role="img" aria-label={alt}>
            {monogram}
          </span>
        ) : (
          <span className={styles.monogram} aria-hidden="true">
            {monogram}
          </span>
        )
      ) : (
        <AhiMark size={36} className={styles.ahiMark} alt={alt} />
      )}
    </span>
  );
}
