import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "camera"
  | "image"
  | "card"
  | "qr"
  | "arrow"
  | "search"
  | "pin"
  | "calendar"
  | "message"
  | "shop"
  | "menu"
  | "close"
  | "heart"
  | "check"
  | "phone"
  | "chevron"
  | "clock"
  | "home"
  | "user"
  | "people"
  | "info"
  | "sliders"
  | "star"
  | "crown"
  | "shield"
  | "external"
  | "mail"
  | "pause"
  | "play"
  | "car"
  | "bed"
  | "coffee"
  | "bell"
  | "plus"
  | "more"
  | "refresh"
  | "swap"
  | "volume"
  | "mute"
  | "share"
  | "eye"
  | "download"
  | "logout"
  | "lock"
  | "key"
  | "globe"
  | "doc"
  | "book"
  | "help"
  | "chart"
  | "layers"
  | "block"
  | "trash"
  | "moon"
  | "sun"
  | "route"
  | "locate"
  | "walk"
  | "turn"
  | "straight"
  | "sister"
  | "knife"
  | "wrench"
  | "medical"
  | "paw"
  | "grid"
  | "ball"
  | "paddle"
  | "board"
  | "clipboard"
  | "approve"
  | "warning"
  | "coin"
  | "film"
  | "megaphone"
  | "medal"
  | "mobile"
  | "tag"
  | "today";

const paths: Record<IconName, ReactNode> = {
  // A tennis ball, a table-tennis paddle and a board for talks (the headquarters on /zajednica).
  ball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6a9 9 0 0 1 0 12.8M18.4 5.6a9 9 0 0 0 0 12.8" />
    </>
  ),
  paddle: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="m14.6 14.6 5.4 5.4" />
      <circle cx="19" cy="6" r="1.5" />
    </>
  ),
  board: <path d="M3 4h18M4.5 4v10.5h15V4M12 14.5V18m-4 3 4-3 4 3" />,
  // The owner's "Danas", the administration's "Odobrenja" and "Opomene" (fifth redesign).
  clipboard: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2.5" />
      <path d="M9 4V2.8h6V4M8.5 10h7M8.5 14h7M8.5 18h4" />
    </>
  ),
  approve: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.2 2.4 2.4 4.6-5" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8 7.5 9.5 4.3-1.5 7.5-4.9 7.5-9.5V6Z" />
      <path d="M12 8.5V13m0 3h.01" />
    </>
  ),
  knife: <path d="M4 20 15 9l3 3-6 6H6Zm11-11 3-5 2 2-2 6" />,
  wrench: <path d="M14.7 6.3a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3Zm0 0L17 4l3 3-2.3 2.3" />,
  // Zdravstvo: a medical cross, so it differs from the heart of Ljepota i njega.
  medical: <path d="M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6Z" />,
  // Ljubimci i veterina: a paw.
  paw: (
    <>
      <path d="M12 12.5c-2.6 0-5.5 3.3-5.5 5.6 0 1.6 1.3 2.4 2.8 2.4 1.2 0 1.8-.6 2.7-.6s1.5.6 2.7.6c1.5 0 2.8-.8 2.8-2.4 0-2.3-2.9-5.6-5.5-5.6Z" />
      <circle cx="8.5" cy="6.5" r="1.8" />
      <circle cx="15.5" cy="6.5" r="1.8" />
      <circle cx="4.8" cy="10.8" r="1.6" />
      <circle cx="19.2" cy="10.8" r="1.6" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="2" />
      <rect x="13" y="4" width="7" height="7" rx="2" />
      <rect x="4" y="13" width="7" height="7" rx="2" />
      <rect x="13" y="13" width="7" height="7" rx="2" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20v-1.5a6.5 6.5 0 0 1 13 0V20m.5-15a3.5 3.5 0 0 1 0 7m2 2.2a5.5 5.5 0 0 1 3.5 5.1v.7" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10.5v6m0-10v.5" />
    </>
  ),
  card: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="3" />
      <path d="M3 9h18M6.5 15h3" />
    </>
  ),
  logout: <path d="M10 4H5v16h5M9 12h12m-4-4 4 4-4 4" />,
  qr: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" />,
  download: (
    <>
      <path d="M12 3v12m-5-5 5 5 5-5M5 15v6h14v-6" />
    </>
  ),
  heart: (
    <path d="M20.8 4.9a5.4 5.4 0 0 0-7.6 0L12 6.1l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 21l8.8-8.5a5.4 5.4 0 0 0 0-7.6Z" />
  ),
  // "Vodi sestra" and the options for sisters; never the verification or the package mark.
  sister: (
    <>
      <path d="M12 20s-7-4.3-7-9.5A4.5 4.5 0 0 1 12 7.7 4.5 4.5 0 0 1 19 10.5C19 15.7 12 20 12 20Z" />
      <path d="M12 3v1.5" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  swap: <path d="M7 4 3 8l4 4M3 8h14m0 4 4 4-4 4m4-4H7" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="14" r="4" />
      <path d="m11 11 9-9M16 6l3 3" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9Z" />
    </>
  ),
  doc: (
    <>
      <path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  book: (
    <>
      <path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z" />
      <path d="M5 17a3 3 0 0 1 3-3h10" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17v.5" />
    </>
  ),
  chart: <path d="M5 20V10M12 20V4M19 20v-7" />,
  layers: (
    <>
      <path d="m12 4 9 5-9 5-9-5Z" />
      <path d="m3 14 9 5 9-5" />
    </>
  ),
  block: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m6 6 12 12" />
    </>
  ),
  trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  route: <path d="M20.5 3.5 3.5 10.6l6.9 3 3 6.9Z" />,
  locate: (
    <>
      <circle cx="12" cy="12" r="6" />
      <path d="M12 2v4m0 12v4M2 12h4m12 0h4" />
    </>
  ),
  walk: (
    <>
      <circle cx="13" cy="4.5" r="1.8" />
      <path d="m9 21 2.5-7-2-2.5 1-4.5 3 1.5 2 2.5 2.5 1M11 14l3 2.5 1 4.5" />
    </>
  ),
  // A turn to the left; mirrored in place for a turn to the right.
  turn: <path d="M18 20v-8a3 3 0 0 0-3-3H6m4-4-4 4 4 4" />,
  straight: <path d="M12 20V5m-5 5 5-5 5 5" />,
  phone: <path d="m7 3 3 5-2 2a15 15 0 0 0 6 6l2-2 5 3c0 3-2 4-4 4C9 20 4 15 3 7c0-2 1-4 4-4Z" />,
  chevron: <path d="m9 5 7 7-7 7" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  bell: (
    <>
      <path d="M18 9a6 6 0 0 0-12 0c0 4-1 6-2 7h16c-1-1-2-3-2-7Z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </>
  ),
  plus: <path d="M5 12h14M12 5v14" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  refresh: <path d="M20 9a8 8 0 0 0-13.6-3L4 8m0-4v4h4m-4 7a8 8 0 0 0 13.6 3l2.4-2m0 4v-4h-4" />,
  volume: <path d="M4 9v6h4l5 4V5L8 9H4Zm12-.6a5 5 0 0 1 0 7.2m2.4-9.5a8 8 0 0 1 0 11.8" />,
  mute: <path d="M4 9v6h4l5 4V5L8 9H4Zm12 1 4 4m0-4-4 4" />,
  share: (
    <>
      <circle cx="5" cy="12" r="2.6" />
      <circle cx="18" cy="5" r="2.6" />
      <circle cx="18" cy="19" r="2.6" />
      <path d="m7.5 10.7 8-4.3m-8 6.9 8 4.3" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  home: (
    <>
      <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.6-2h5.8L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  // A photo: a frame with the sun over a hill (the picture button of a message).
  image: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.6" />
      <path d="m4 16.5 4.6-4.6 4 4 2.6-2.6 4.8 4.8" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="7" r="4" />
      <path d="M4 21v-3a8 8 0 0 1 16 0v3" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h7m4 0h5M4 17h3m4 0h9" />
      <circle cx="13" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z" />,
  crown: <path d="m3 7 4.5 3.5L12 4l4.5 6.5L21 7l-2 10H5ZM6 20h12" />,
  shield: (
    <path d="M12 3 4.5 6v5.5c0 4.2 2.8 7.5 7.5 9.5 4.7-2 7.5-5.3 7.5-9.5V6Zm-3.2 8.8 2.3 2.4 4.2-4.6" />
  ),
  external: (
    <>
      <path d="M13 4h7v7m0-7L10 14M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 6 9 7 9-7" />
    </>
  ),
  pause: (
    <>
      <path d="M8 5v14M16 5v14" />
    </>
  ),
  play: <path d="m8 4 12 8-12 8Z" />,
  bed: <path d="M3 18v3m18-3v3M3 18v-6h18v6ZM5 12V5h14v7M8 12V9h3v3m2 0V9h3v3" />,
  car: (
    <>
      <path d="m5 7 2-4h10l2 4 2 3v8H3v-8Zm0 0h14M3 13h18M5 18v3m14-3v3M6 10h2m8 0h2" />
    </>
  ),
  coffee: (
    <>
      <path d="M4 9h12v5a6 6 0 0 1-12 0Zm12 0h2a3 3 0 0 1 0 6h-2M3 22h15M7 3v3m5-3v3" />
    </>
  ),
  arrow: (
    <>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </>
  ),
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  pin: (
    <>
      <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="3" />
      <path d="M8 3v4m8-4v4M4 11h16m-11 4h2m3 0h1m-6 3h2" />
    </>
  ),
  message: (
    <>
      <path d="M20 11.5a8 8 0 0 1-8 8H5l-3 2v-10a9 9 0 0 1 18 0Z" />
      <path d="M7 10h8m-8 4h5" />
    </>
  ),
  shop: (
    <>
      <path d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M9 20v-6h6v6" />
    </>
  ),
  menu: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </>
  ),
  close: (
    <>
      <path d="m6 6 12 12M18 6 6 18" />
    </>
  ),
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
};

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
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
      {paths[name]}
    </svg>
  );
}
