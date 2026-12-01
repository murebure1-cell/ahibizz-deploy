import hop from "./logo-hop.module.css";
import { logoSymbol } from "./logo-paths";

/**
 * The symbol hops once (LogoAnimSkok "Znak poskoči"): it squashes, jumps, lands and settles,
 * with its shadow shrinking while it is in the air. For a rare success, such as a business that
 * has just been published or sent for review. Mount it with the moment; it plays once on mount
 * and then stands still. Decorative: the words beside it carry the news.
 */
export function LogoHop({ className }: { className?: string }) {
  return (
    <svg
      className={className ? `${hop.symbolHop} ${className}` : hop.symbolHop}
      viewBox="218 236 132 156"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse className={hop.shadow} cx="283.96" cy="383.94" rx="46" ry="5" fill="currentColor" />
      <g className={hop.symbol}>
        {logoSymbol.map((path) => (
          <path key={path.transform} transform={path.transform} d={path.d} fill="currentColor" />
        ))}
      </g>
    </svg>
  );
}
