import type { PoolClient } from "pg";
import {
  type BusinessFacts,
  type BusinessFilter,
  type BusinessPage,
  type BusinessView,
  businessesPerPage,
  businessStanding,
} from "../../lib/admin-businesses";
import { attentionRules } from "../../lib/admin-home";
import { csv } from "../../lib/admin-overview";
import { accountDate } from "../../lib/display-date";
import { foldedSearch, privateSearchable, privateSearchWords } from "../directory/read-service";

type Query = Pick<PoolClient, "query">;

/** The description of a business `b` says something; none at all is the shortest one. */
export const describedSql = `(char_length(btrim(COALESCE(b.description,'')))>=${attentionRules.shortDescription})`;
/** What `businessStanding` asks of a business `b`. */
export const businessFacts = `
  b.status, b.suspended_at IS NOT NULL AS suspended,
  b.latitude IS NOT NULL AND b.longitude IS NOT NULL AS "hasPin",
  EXISTS (SELECT 1 FROM directory_business_image i
           WHERE i.business_id=b.id AND i.kind<>'logo') AS "hasPhoto",
  ${describedSql} AS described,
  b.editorial_revision IS NOT NULL OR EXISTS (
    SELECT 1 FROM directory_business_image_proposal p WHERE p.business_id=b.id) AS changes`;

/** $1 the words searched for: the name, the place, the description and the owner. */
const businesses = `
  WITH business AS (
    SELECT b.id, b.title, b.city, b.address_line AS address, b.contact_phone AS phone,
           b.published_at AS published, b.updated_at AS updated, c.name AS category,
           u.id AS "ownerId", u.name AS owner, u.email, ${businessFacts}
      FROM directory_business b
      JOIN auth_user u ON u.id=b.owner_user_id
      LEFT JOIN directory_category c ON c.id=b.category_id
     WHERE b.deleted_at IS NULL
       AND (cardinality($1::text[])=0 OR ${foldedSearch(privateSearchable)} ILIKE ALL ($1::text[]))
  )`;

const waits = "(status='pending' OR (status='published' AND changes))";
const filters: Record<BusinessFilter, string> = {
  sve: "true",
  "ceka-pregled": waits,
  objavljene: "status='published'",
  nacrti: "status='draft' AND NOT suspended",
  "bez-fotografije": `status='published' AND NOT "hasPhoto"`,
  "bez-tacke": `status='published' AND NOT "hasPin"`,
  "kratak-opis": "status='published' AND NOT described",
  sakrivene: "status='archived' OR suspended",
};

type Stored = BusinessFacts & {
  id: string;
  title: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  published: Date | null;
  updated: Date;
  category: string | null;
  ownerId: string;
  owner: string;
  email: string;
};
/** What waits for a look first, then the ones changed last. */
async function select(client: Query, { show, q }: BusinessView, limit: number | null, offset = 0) {
  return (
    await client.query<Stored>(
      `${businesses} SELECT * FROM business WHERE ${filters[show]}
        ORDER BY ${waits} DESC, updated DESC, id LIMIT $2 OFFSET $3`,
      [privateSearchWords(q), limit, offset],
    )
  ).rows;
}

export async function readBusinesses(client: Query, view: BusinessView): Promise<BusinessPage> {
  const rows = await select(client, view, businessesPerPage, (view.page - 1) * businessesPerPage);
  const { rows: counts } = await client.query<Record<BusinessFilter, number>>(
    `${businesses} SELECT ${Object.entries(filters)
      .map(([id, where]) => `count(*) FILTER (WHERE ${where})::int AS "${id}"`)
      .join(", ")} FROM business`,
    [privateSearchWords(view.q)],
  );
  if (!counts[0]) throw new Error("businesses_unavailable");
  return {
    counts: counts[0],
    rows: rows.map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      city: row.city,
      owner: { id: row.ownerId, name: row.owner },
      ...businessStanding(row),
    })),
  };
}

/** The same list as a table, whole: the filter and the search hold, the page does not. */
export async function businessesCsv(client: Query, view: BusinessView): Promise<string> {
  const rows = await select(client, view, null);
  return csv([
    [
      "naziv",
      "kategorija",
      "mjesto",
      "adresa",
      "telefon",
      "vlasnik",
      "email_vlasnika",
      "stanje",
      "objavljena",
      "zadnja_izmjena",
    ],
    ...rows.map((row) => [
      row.title,
      row.category,
      row.city,
      row.address,
      row.phone,
      row.owner,
      row.email,
      businessStanding(row).label,
      row.published && accountDate(row.published),
      accountDate(row.updated),
    ]),
  ]);
}
