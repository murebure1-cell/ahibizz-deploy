import { categoryKind } from "../../lib/category-look";
import { categoryIcons } from "./category-icons";
import styles from "./category-mark.module.css";

/**
 * A category's mark (owner, 2026-12-14, variant B): its duotone icon in its own colour inside a
 * soft circle of that colour. Decorative: the category's name always stands beside it.
 */
export function CategoryMark({
  name,
  size = "md",
  className,
}: {
  /** The category's Bosnian name, as stored. */
  name: string | null | undefined;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const kind = categoryKind(name);
  const icon = categoryIcons[kind];
  return (
    <span
      className={`${styles.mark}${className ? ` ${className}` : ""}`}
      data-kat={kind}
      data-size={size}
      aria-hidden="true"
    >
      <svg viewBox="0 0 256 256" aria-hidden="true" focusable="false">
        <path d={icon.soft} opacity="0.2" />
        <path d={icon.line} />
      </svg>
    </span>
  );
}
