// SQL shared by the directory's business object and the owner's view; it imports nothing, so the
// directory may read it without a cycle.
export const rank = (level: string) => `array_position(ARRAY['bronze','silver','gold'], ${level})`;
export const notRevoked = (award: string) =>
  `NOT EXISTS (SELECT 1 FROM business_badge_revocation v
     WHERE v.business_id=${award}.business_id AND v.badge=${award}.badge)`;
/**
 * B1: the badges a business holds, for the directory's business object (`alias`: the business).
 * Held and not revoked, the highest level of each, strongest first.
 */
export const businessBadgesProjection = (alias = "b") =>
  `COALESCE((SELECT jsonb_agg(jsonb_build_object('id',h.badge,'level',h.level) ORDER BY h.rank DESC,h.badge)
     FROM (SELECT DISTINCT ON (a.badge) a.badge,a.level,${rank("a.level")} AS rank FROM business_badge a
       WHERE a.business_id=${alias}.id AND a.lost_at IS NULL AND ${notRevoked("a")}
       ORDER BY a.badge,${rank("a.level")} DESC) h),'[]'::jsonb) AS badges`;
