// Author eligibility is independent of personal-profile visibility. Private people remain anonymous.
// A guest's review (migration 0072) has no account: it counts once the guest opened the e-mailed
// link. Every query using these joins the author with LEFT JOIN auth_user a.
export const reviewAuthorEligibility = `((r.author_user_id IS NULL AND r.guest_confirmed_at IS NOT NULL) OR (a.approval='approved' AND a."emailVerified"=true AND a.role IN ('member','owner')))`;
export const reviewBusinessEligibility = `b.status='published' AND o.approval='approved' AND o."emailVerified"=true AND o.role IN ('member','owner')`;
export const reviewVisibility = `NOT r.withdrawn AND NOT r.hidden AND r.author_user_id IS DISTINCT FROM b.owner_user_id AND ${reviewAuthorEligibility}`;
/** "Uz dokaz": the administration accepted the review's receipt or photo. */
export const reviewWithProof = `EXISTS(SELECT 1 FROM business_review_proof proof WHERE proof.review_id=r.id AND proof.decision='accepted')`;
/** Trusted internal SQL alias only. DTO is reviews:{count:number,sum:number}, average=sum/count iff count>0. */
export function businessReviewsProjection(alias = "b"): string {
  if (!/^[a-z][a-z0-9_]*$/i.test(alias)) throw new Error("invalid_sql_alias");
  return `(SELECT json_build_object('count',count(*)::integer,'sum',COALESCE(sum(r.rating),0)::integer) FROM business_review r LEFT JOIN auth_user a ON a.id=r.author_user_id WHERE r.business_id=${alias}.id AND NOT r.withdrawn AND NOT r.hidden AND r.author_user_id IS DISTINCT FROM ${alias}.owner_user_id AND ${reviewAuthorEligibility}) AS reviews`;
}
