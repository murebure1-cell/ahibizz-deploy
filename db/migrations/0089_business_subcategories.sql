-- Up to three subcategories per business (owner's decisions of 2026-12-08, canvas "AhiBizz
-- potkategorije"): subcategory_id stays the main one, shown on the card; up to two more of the
-- same main category are kept here, in the order chosen. The application checks that each is a
-- subcategory of the business's category; a change to a published business goes through the
-- same review as every other field (editorial_revision, 0018).
ALTER TABLE directory_business
  ADD COLUMN extra_subcategory_ids uuid[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT directory_business_extra_subcategories CHECK (
    cardinality(extra_subcategory_ids) <= 2
    AND (cardinality(extra_subcategory_ids) = 0 OR subcategory_id IS NOT NULL)
    AND NOT (subcategory_id = ANY(extra_subcategory_ids))
    AND array_position(extra_subcategory_ids, NULL) IS NULL
  );
CREATE INDEX directory_business_extra_subcategories_idx
  ON directory_business USING gin (extra_subcategory_ids)
  WHERE cardinality(extra_subcategory_ids) > 0;
