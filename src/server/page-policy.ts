import { createHash } from "node:crypto";
import { appearanceBootstrap } from "../lib/appearance";
import { logoColdOpenBootstrap } from "../lib/logo-cold-open";
import { logoIntroBootstrap } from "../lib/logo-intro";
import { wwwAliasBootstrap } from "../lib/origin-alias";
import { installCaptureBootstrap } from "../lib/pwa-install";

const sha256 = (script: string) =>
  `'sha256-${createHash("sha256").update(script).digest("base64")}'`;

// Our own inline scripts are fixed texts, allowed by their hash; Next's own scripts carry the
// page's nonce, and what they load ('strict-dynamic') is allowed with them, Google Maps included.
const fixedHashes = [
  appearanceBootstrap,
  installCaptureBootstrap,
  logoIntroBootstrap,
  logoColdOpenBootstrap,
]
  .map(sha256)
  .join(" ");

// Next sends one policy per page, the one written here; a policy from next.config.ts would be
// replaced by it. So the page's framing rule stands here as well. The two previews are framed
// by the editors on this same site.
function framing(pathname: string): string {
  if (pathname === "/sadrzaj/izgled/pregled")
    return "frame-ancestors 'self'; form-action 'none'; connect-src 'none'";
  return pathname === "/pregled-naslovne" ? "frame-ancestors 'self'" : "frame-ancestors 'none'";
}

/**
 * The policy of a page: its framing rule and its script rule. Anything else, a script written into the page by someone else
 * above all, does not run. `https:` and 'unsafe-inline' only matter to old browsers that know
 * neither nonces nor 'strict-dynamic'; every current browser ignores them here.
 */
export function pagePolicy(
  pathname: string,
  nonce: string,
  origin: string | null,
  development: boolean,
): string {
  const alias = wwwAliasBootstrap(origin);
  return [
    `${framing(pathname)}; base-uri 'self'; object-src 'none'; `,
    // 'wasm-unsafe-eval' lets the 3D model's decoder on /zajednica compile; it allows no eval().
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval' ${fixedHashes}`,
    alias ? ` ${sha256(alias)}` : "",
    // React's development build evaluates code; the production build does not.
    development ? " 'unsafe-eval'" : "",
    // The service worker is a file of this site; the 3D model on /zajednica decodes in a blob worker.
    " https: 'unsafe-inline'; worker-src 'self' blob:",
  ].join("");
}
