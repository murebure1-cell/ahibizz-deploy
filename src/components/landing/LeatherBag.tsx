import { useId } from "react";
import styles from "./landing-set.module.css";

/*
 * The black leather business bag as drawn on "Web početna" (Kožna poslovna torba, 2026-11-30):
 * an illustration, not a photograph and not a product for sale. Seen from the front, tall enough
 * for a laptop and folders; colours are the bag's own tokens in landing-set.module.css, and a
 * light sweeps across it now and then (still under reduced motion).
 */
const bodyPath =
  "M165 126H435Q472 127 474 164L478 372Q479 388 463 388H137Q121 388 122 372L126 164Q128 127 165 126Z";
const handleClipPath = "M232 122V104C232 35 368 35 368 104V122H356V104C356 49 244 49 244 104V122Z";
const zipPath = "M141 158Q145 140 171 139.5H429Q455 140 459 158";

type BagIds = Record<
  "lea" | "lea2" | "side" | "gloss" | "pocket" | "sweep" | "floor" | "grain" | "body" | "clip",
  string
>;

/** A side ring: the leather tab, its stitching and the metal ring for a shoulder strap. */
function SideRing({ ids, side }: { ids: BagIds; side: "left" | "right" }) {
  const left = side === "left";
  return (
    <>
      <rect x={left ? 121 : 465} y="175" width="14" height="18" rx="3" fill={`url(#${ids.lea2})`} />
      <path
        d={left ? "M128 177.5V190.5" : "M472 177.5V190.5"}
        strokeWidth="0.9"
        strokeDasharray="2.2 2"
        style={{ stroke: "var(--bag-stitch)" }}
      />
      <path
        d={
          left
            ? "M122 173Q109 173 109 184Q109 195 122 195"
            : "M478 173Q491 173 491 184Q491 195 478 195"
        }
        fill="none"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ stroke: "var(--bag-hardware)" }}
      />
      <path
        d={left ? "M120 175Q111 175 111 183" : "M480 175Q489 175 489 183"}
        fill="none"
        strokeWidth="1"
        strokeLinecap="round"
        style={{ stroke: "var(--bag-hardware-hi)" }}
      />
    </>
  );
}

/** A handle tab: the leather strap end, its stitching, a mint line and the metal clamp. */
function HandleTab({ ids, x }: { ids: BagIds; x: number }) {
  return (
    <>
      <rect x={x} y="118" width="24" height="76" rx="6" fill={`url(#${ids.lea2})`} />
      <rect
        x={x + 4}
        y="124"
        width="16"
        height="58"
        rx="3.5"
        fill="none"
        strokeWidth="0.9"
        strokeDasharray="2.6 2.6"
        style={{ stroke: "var(--bag-stitch)" }}
      />
      <rect
        x={x + 3}
        y="186.4"
        width="18"
        height="2.6"
        rx="1.3"
        style={{ fill: "var(--bag-accent)" }}
      />
      <rect
        x={x + 3}
        y="111"
        width="18"
        height="12"
        rx="3"
        style={{ fill: "var(--bag-hardware)" }}
      />
      <rect
        x={x + 3}
        y="111"
        width="18"
        height="2"
        rx="1"
        style={{ fill: "var(--bag-hardware-hi)" }}
      />
    </>
  );
}

/** The bag, decorative: the frame around it carries the description for assistive technology. */
export function LeatherBag() {
  const base = useId();
  const ids = Object.fromEntries(
    ["lea", "lea2", "side", "gloss", "pocket", "sweep", "floor", "grain", "body", "clip"].map(
      (name) => [name, `${base}bag-${name}`],
    ),
  ) as BagIds;
  return (
    <svg
      className={styles.bagArt}
      aria-hidden="true"
      viewBox="0 34 600 380"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={ids.lea} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--bag-leather-0)" }} />
          <stop offset="0.5" style={{ stopColor: "var(--bag-leather-1)" }} />
          <stop offset="1" style={{ stopColor: "var(--bag-leather-2)" }} />
        </linearGradient>
        <linearGradient id={ids.lea2} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--bag-leather-0)" }} />
          <stop offset="1" style={{ stopColor: "var(--bag-leather-2)" }} />
        </linearGradient>
        <linearGradient id={ids.side} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopOpacity="0.75" style={{ stopColor: "var(--bag-leather-2)" }} />
          <stop offset="0.12" stopOpacity="0" style={{ stopColor: "var(--bag-leather-2)" }} />
          <stop offset="0.88" stopOpacity="0" style={{ stopColor: "var(--bag-leather-2)" }} />
          <stop offset="1" stopOpacity="0.75" style={{ stopColor: "var(--bag-leather-2)" }} />
        </linearGradient>
        <linearGradient id={ids.gloss} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" style={{ stopColor: "var(--bag-gloss)" }} />
          <stop offset="0.38" stopOpacity="0" style={{ stopColor: "var(--bag-gloss)" }} />
        </linearGradient>
        <linearGradient id={ids.pocket} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopOpacity="0.55" style={{ stopColor: "var(--bag-leather-2)" }} />
          <stop offset="0.18" stopOpacity="0" style={{ stopColor: "var(--bag-leather-2)" }} />
        </linearGradient>
        <linearGradient id={ids.sweep} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopOpacity="0" style={{ stopColor: "var(--bag-sweep)" }} />
          <stop offset="0.5" style={{ stopColor: "var(--bag-sweep)" }} />
          <stop offset="1" stopOpacity="0" style={{ stopColor: "var(--bag-sweep)" }} />
        </linearGradient>
        <radialGradient id={ids.floor} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" style={{ stopColor: "var(--bag-floor)" }} />
          <stop offset="1" stopOpacity="0" style={{ stopColor: "var(--bag-floor)" }} />
        </radialGradient>
        <filter id={ids.grain} x="0" y="0" width="1" height="1">
          <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="7" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -0.75" />
        </filter>
        <clipPath id={ids.body}>
          <path d={bodyPath} />
        </clipPath>
        <clipPath id={ids.clip}>
          <path d={bodyPath} />
          <path d={handleClipPath} />
        </clipPath>
      </defs>
      <ellipse cx="300" cy="392" rx="216" ry="17" fill={`url(#${ids.floor})`} />
      <path
        d="M238 134V104C238 42 362 42 362 104V134"
        transform="translate(0 -6)"
        fill="none"
        strokeWidth="8"
        strokeLinecap="round"
        style={{ stroke: "var(--bag-leather-1)" }}
      />
      <path d={bodyPath} fill={`url(#${ids.lea})`} />
      <g clipPath={`url(#${ids.body})`}>
        <rect
          x="113"
          y="118"
          width="374"
          height="278"
          filter={`url(#${ids.grain})`}
          opacity="0.07"
        />
      </g>
      <path d={bodyPath} fill={`url(#${ids.side})`} />
      <path d={bodyPath} fill={`url(#${ids.gloss})`} />
      <g clipPath={`url(#${ids.body})`}>
        <rect x="118" y="252" width="364" height="140" fill={`url(#${ids.pocket})`} />
      </g>
      <SideRing ids={ids} side="left" />
      <SideRing ids={ids} side="right" />
      <path
        d="M166 135H434Q463 136 465 165L469 371Q469 379 461 379H139Q131 379 131 371L135 165Q137 136 166 135Z"
        fill="none"
        strokeWidth="1"
        strokeDasharray="4 3.6"
        opacity="0.75"
        style={{ stroke: "var(--bag-stitch)" }}
      />
      <path
        d={zipPath}
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        style={{ stroke: "var(--bag-leather-2)" }}
      />
      <path
        d={zipPath}
        fill="none"
        strokeWidth="1.2"
        strokeDasharray="1.6 1.8"
        style={{ stroke: "var(--bag-hardware)" }}
      />
      <g transform="rotate(4 404 139.5)">
        <circle
          cx="404"
          cy="139.5"
          r="3.4"
          fill="none"
          strokeWidth="1.5"
          style={{ stroke: "var(--bag-hardware-hi)" }}
        />
        <rect
          x="400.5"
          y="142.5"
          width="7"
          height="15"
          rx="3.5"
          style={{ fill: "var(--bag-accent)" }}
        />
      </g>
      <path
        d="M238 122V104C238 42 362 42 362 104V122"
        fill="none"
        stroke={`url(#${ids.lea2})`}
        strokeWidth="10"
        strokeLinecap="round"
      />
      <path
        d="M238 114V104C238 42 362 42 362 104V114"
        transform="translate(-3 -2)"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        style={{ stroke: "var(--bag-gloss)" }}
      />
      <HandleTab ids={ids} x={226} />
      <HandleTab ids={ids} x={350} />
      <text
        x="300"
        y="190.8"
        textAnchor="middle"
        fontSize="15"
        fontWeight="800"
        letterSpacing="0"
        style={{ fontFamily: "var(--font-sans)", fill: "var(--bag-deboss-hi)" }}
      >
        ahibizz
      </text>
      <text
        x="300"
        y="190"
        textAnchor="middle"
        fontSize="15"
        fontWeight="800"
        letterSpacing="0"
        style={{ fontFamily: "var(--font-sans)", fill: "var(--bag-deboss-lo)" }}
      >
        ahibizz
      </text>
      <rect
        x="152"
        y="244"
        width="296"
        height="8"
        rx="4"
        style={{ fill: "var(--bag-leather-2)" }}
      />
      <path
        d="M158 248H442"
        strokeWidth="1.3"
        strokeDasharray="1.6 1.8"
        style={{ stroke: "var(--bag-hardware)" }}
      />
      <path d="M152 255.5H448" strokeWidth="1" style={{ stroke: "var(--bag-gloss)" }} />
      <path
        d="M148 240H452M148 257H452"
        strokeWidth="0.9"
        strokeDasharray="3 3"
        opacity="0.6"
        style={{ stroke: "var(--bag-stitch)" }}
      />
      <g transform="rotate(-6 164 248)">
        <circle
          cx="164"
          cy="248"
          r="3.4"
          fill="none"
          strokeWidth="1.5"
          style={{ stroke: "var(--bag-hardware-hi)" }}
        />
        <rect
          x="160.5"
          y="251"
          width="7"
          height="19"
          rx="3.5"
          style={{ fill: "var(--bag-accent)" }}
        />
      </g>
      <g clipPath={`url(#${ids.clip})`}>
        <rect
          className={styles.bagSheen}
          x="-170"
          y="40"
          width="110"
          height="380"
          fill={`url(#${ids.sweep})`}
        />
      </g>
    </svg>
  );
}
