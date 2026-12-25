import type { SVGProps } from "react";
import { iconPaths } from "./icon-paths";

export type IconName = keyof typeof iconPaths | "sister";

/**
 * An icon by name, the same drawings as in the Play app. `fill` other than "none" draws the chosen
 * state (a star is always whole). The soft fill under the line shows where the place sets
 * `--icon-soft` (the rows of a list).
 */
export function Icon({
  name,
  fill = "none",
  strokeWidth: _strokeWidth,
  ...props
}: SVGProps<SVGSVGElement> & { name: IconName }) {
  const icon: { line: string; soft?: string; full?: string } | null =
    name === "sister" ? null : iconPaths[name];
  const whole = fill !== "none" || name === "star";
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 256 256"
      aria-hidden="true"
      data-icon={name}
      {...props}
    >
      {icon ? (
        <>
          {icon.soft && !whole && (
            <path
              d={icon.soft}
              fill="currentColor"
              stroke="none"
              style={{ opacity: "var(--icon-soft, 0)" }}
            />
          )}
          <path
            d={(whole && icon.full) || icon.line}
            fill={whole && fill !== "none" ? fill : "currentColor"}
            stroke="none"
          />
        </>
      ) : (
        // "Vlasnica je sestra" and the options for sisters; never the verification or the package mark.
        <path
          d="M12 20s-7-4.3-7-9.5A4.5 4.5 0 0 1 12 7.7 4.5 4.5 0 0 1 19 10.5C19 15.7 12 20 12 20ZM12 3v1.5"
          transform="scale(10.667)"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
