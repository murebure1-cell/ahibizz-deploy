import { msg } from "../../lib/i18n/translate";
import type { DesignScreen, VisualDesign } from "../../lib/visual-design";

export const screens = [
  ["home", msg("Početna")],
  ["search", msg("Pretraga")],
  ["business", msg("Djelatnost")],
  ["auth", msg("Prijava")],
  ["account", msg("Moj nalog")],
  ["profile", msg("Lični profil")],
  ["messages", msg("Poruke")],
  ["booking", msg("Termini")],
  ["admin", msg("Administracija")],
] as const satisfies readonly (readonly [Exclude<DesignScreen, "global">, string])[];

export type SimulatorScreen = (typeof screens)[number][0];
export function isScreen(screen: unknown): screen is SimulatorScreen {
  return screens.some(([id]) => id === screen);
}
export type FrameState = {
  design: VisualDesign;
  screen: SimulatorScreen;
  dark: boolean;
  inspect: boolean;
  selected: string;
};
export const frameChannel = "ahibizz-design-frame-v1";
export function screenForPath(url: URL): SimulatorScreen | null {
  const path = url.pathname;
  if (path === "/" || path === "/pocetna") return "home";
  if (path === "/pretraga") return "search";
  if (path.startsWith("/djelatnosti/")) return "business";
  if (path === "/prijava" || path === "/registracija") return "auth";
  if (path.startsWith("/ljudi")) return "profile";
  if (path === "/nalog")
    return url.searchParams.get("odjeljak") === "poruke"
      ? "messages"
      : url.searchParams.get("odjeljak") === "termini"
        ? "booking"
        : "account";
  if (path.startsWith("/poruke")) return "messages";
  if (path === "/administracija") return "admin";
  return null;
}
