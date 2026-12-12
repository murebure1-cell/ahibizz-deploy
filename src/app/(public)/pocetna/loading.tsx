import { HomeSkeleton } from "../../../components/home/HomeSkeleton";
import { getTranslator } from "../../../server/i18n";

// Početna has no 404 of its own, so it can stream: the skeleton of pills and cards stands while
// the server prepares the page (the layout's requireOpen has already decided who enters).
export default async function Loading() {
  const t = await getTranslator();
  return <HomeSkeleton label={t("Učitavanje stranice")} />;
}
