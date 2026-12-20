import { COMMUNITY_RULES_VERSION, communityRules } from "./community-rules";
import { msg, type Translate } from "./i18n/translate";

/**
 * Texts the Play app reads from the server (docs: API.md Dio 7): "Uslovi korištenja" are the
 * community rules of /pravila-zajednice, the one legal text members accept; "Licence" names the
 * open-source software the app is built on. Package names and licences are not translated.
 */
const openSource = [
  ["React", "MIT", "https://github.com/facebook/react"],
  ["React Native", "MIT", "https://github.com/facebook/react-native"],
  ["Expo", "MIT", "https://github.com/expo/expo"],
  ["Expo Router", "MIT", "https://github.com/expo/expo"],
  ["react-native-maps", "MIT", "https://github.com/react-native-maps/react-native-maps"],
  ["react-native-svg", "MIT", "https://github.com/software-mansion/react-native-svg"],
  ["react-native-screens", "MIT", "https://github.com/software-mansion/react-native-screens"],
  [
    "react-native-safe-area-context",
    "MIT",
    "https://github.com/AppAndFlow/react-native-safe-area-context",
  ],
  ["react-native-webview", "MIT", "https://github.com/react-native-webview/react-native-webview"],
  [
    "@react-native-async-storage/async-storage",
    "MIT",
    "https://github.com/react-native-async-storage/async-storage",
  ],
  ["react-native-compressor", "MIT", "https://github.com/numandev1/react-native-compressor"],
  ["qrcode-generator", "MIT", "https://github.com/kazuhikoarase/qrcode-generator"],
  ["Phosphor Icons", "MIT", "https://phosphoricons.com"],
  ["Figtree", "SIL Open Font License 1.1", "https://github.com/erikdkennedy/figtree"],
] as const;

export const appTextIds = ["uslovi", "licence"] as const;
export type AppTextId = (typeof appTextIds)[number];
export const appTextId = (value: unknown): AppTextId | null =>
  appTextIds.find((id) => id === value) ?? null;

export function appText(id: AppTextId, t: Translate) {
  if (id === "uslovi")
    return {
      id,
      title: t(msg("Uslovi korištenja")),
      version: COMMUNITY_RULES_VERSION,
      paragraphs: communityRules.map((rule) => t(rule)),
      web: "/pravila-zajednice",
    };
  return {
    id,
    title: t(msg("Licence")),
    paragraphs: [
      t(
        msg(
          "AhiBizz aplikacija je napravljena uz softver otvorenog koda. Glavni paketi i njihove licence su ispod.",
        ),
      ),
      t(
        msg(
          "Puni tekst svake licence nalazi se uz izvorni kod paketa. Zahvaljujemo autorima koji ga dijele.",
        ),
      ),
    ],
    items: openSource.map(([name, licence, url]) => ({ name, licence, url })),
  };
}
