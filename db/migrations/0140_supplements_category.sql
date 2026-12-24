-- "Dodaci prehrani i suplementi" (owner, 2026-12-24): food by regulation, so under Namirnice and not
-- under Zdravstvo, which would read as a promise to heal. Left out where the main category is missing.
INSERT INTO directory_category(id,name,slug,parent_id)
SELECT '53b035af-0c60-4b31-ba10-ef85b9653864'::uuid, 'Dodaci prehrani i suplementi', 'namirnice-dodaci-prehrani', p.id
  FROM directory_category p
 WHERE p.slug='namirnice' AND p.parent_id IS NULL
ON CONFLICT (slug) DO NOTHING;
