import type { SVGProps } from "react";

/**
 * Icons the fifth version's account screens draw that the shared set (components/Icon.tsx) does
 * not have yet, in the same 24px stroke style: Ahi credits (a stack of coins), Reels (a film),
 * Marketing (a megaphone, or a tag in the owner's menu), badges (a medal) and the installed app
 * (a phone in hand).
 */
const shapes = {
  coin: (
    <>
      <ellipse cx="12" cy="6.5" rx="7" ry="3" />
      <path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
    </>
  ),
  film: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="3" />
      <path d="M3.5 9h17M8.5 4l2 5M14 4l2 5" />
      <path d="M10.5 12.5v4.2l3.6-2.1-3.6-2.1Z" />
    </>
  ),
  megaphone: (
    <>
      <path d="M3.5 10v4h3l8 5V5l-8 5h-3Z" />
      <path d="M18 9a4.2 4.2 0 0 1 0 6" />
    </>
  ),
  medal: (
    <>
      <circle cx="12" cy="9" r="5.5" />
      <path d="M8.8 13.5 7.5 21l4.5-2.6 4.5 2.6-1.3-7.5" />
    </>
  ),
  mobile: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </>
  ),
  tag: (
    <>
      <path d="M4 4h8l8 8-8 8-8-8V4Z" />
      <circle cx="8.5" cy="8.5" r="1.4" />
    </>
  ),
  today: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2.5" />
      <path d="M9 4V2.8h6V4M8.5 10h7M8.5 14h7M8.5 18h4" />
    </>
  ),
} as const;

export type AccountIconName = keyof typeof shapes;

export function AccountIcon({
  name,
  ...props
}: SVGProps<SVGSVGElement> & { name: AccountIconName }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={name}
      {...props}
    >
      {shapes[name]}
    </svg>
  );
}
