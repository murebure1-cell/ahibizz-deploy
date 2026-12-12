import type { BusinessMenu } from "../../lib/business-menu";
import { readPublicMenu } from "../../server/business-menu";
import { getDatabase } from "../../server/db";
import { BusinessMenuView } from "./BusinessMenuView";

/** Reads the menu on the server; a business page still opens when it cannot be read. */
export async function BusinessMenuBlock({ businessId }: { businessId: string }) {
  try {
    const database = getDatabase();
    if (!database.configured()) return null;
    return <BusinessMenuSections menu={await readPublicMenu(database, businessId)} />;
  } catch {
    return null;
  }
}

/** "Jelovnik" and "Porijeklo mesa" on a business page; nothing where the business has neither. */
export function BusinessMenuSections({ menu }: { menu: BusinessMenu }) {
  if (!menu.items.length && !menu.meat.length) return null;
  return <BusinessMenuView menu={menu} />;
}
