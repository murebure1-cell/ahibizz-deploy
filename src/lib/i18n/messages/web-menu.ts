import type { Messages } from "./types";

// The web top menu (from 1000px, drawing Početna 2026-12-01): the dock's destinations as words.
export const webMenu: Messages = {
  "Glavni meni": ["Main menu", "Hauptmenü", "القائمة الرئيسية", "Ana menü"],
  "Sve lokacije": ["All locations", "Alle Orte", "كل المواقع", "Tüm konumlar"],
  "Mjesto: {place}": ["Place: {place}", "Ort: {place}", "المكان: {place}", "Yer: {place}"],
  "Nepročitanih razgovora: {count}": [
    "Unread conversations: {count}",
    "Ungelesene Unterhaltungen: {count}",
    "المحادثات غير المقروءة: {count}",
    "Okunmamış sohbetler: {count}",
  ],
  // The administration account's places in the dock and menus (owner, 2026-12-03)
  Sadržaj: ["Content", "Inhalte", "المحتوى", "İçerik"],
  // The administration menu's tools item, named on the way back from the screens it opens.
  Alati: ["Tools", "Werkzeuge", "الأدوات", "Araçlar"],
};
