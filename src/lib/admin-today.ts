import { msg } from "./i18n/translate";

export const adminQueues = [
  {
    id: "accounts",
    title: "Nalozi za odobrenje",
    href: "/administracija?odjeljak=odobrenja",
    icon: "user",
  },
  {
    id: "businesses",
    title: "Djelatnosti i izmjene",
    href: "/administracija?odjeljak=pregled",
    icon: "shop",
  },
  { id: "reports", title: "Zahtjevi i prijave", href: "/administracija/zahtjevi", icon: "shield" },
  // New applications of investors (AHI Investment, first phase).
  {
    id: "investors",
    title: "Prijave investitora",
    href: "/administracija/investitori",
    icon: "chart",
  },
  // Reels sent by owners and not yet looked at (the same list as "Pregled Reelsa").
  { id: "reels", title: msg("Reelovi za pregled"), href: "/administracija/reels", icon: "play" },
] as const;

export type AdminQueueId = (typeof adminQueues)[number]["id"];
export type AdminTodayRow = { id: AdminQueueId; count: number; oldestAt: string | null };
