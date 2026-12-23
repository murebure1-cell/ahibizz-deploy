/**
 * When a business is public, said in one place for every list, page, form and count: published, not
 * deleted, of an approved owner with a confirmed e-mail. The arguments are the names the query gives
 * to directory_business and to its owner's auth_user.
 */
export const publicBusinessOf = (business: string, owner: string) =>
  `${business}.deleted_at IS NULL AND ${business}.status = 'published' AND ${owner}.approval = 'approved' AND ${owner}."emailVerified" = true`;
export const publicBusinessWhere = publicBusinessOf("b", "u");
