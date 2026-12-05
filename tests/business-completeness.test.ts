import assert from "node:assert/strict";
import test from "node:test";
import {
  businessGapLabel,
  businessGaps,
  type CompletenessFacts,
  completenessOfBusiness,
  missingBusinessParts,
} from "../src/lib/business-completeness";

const complete: CompletenessFacts = {
  addressLine: "Primjer ulica 1",
  city: "Tuzla",
  latitude: 44.54,
  longitude: 18.67,
  contactPhone: "+387 61 000 000",
  description: "Izmišljena djelatnost.",
  subcategoryId: "sub",
  categoryHasSubcategories: true,
  hasLogo: true,
  hasCover: true,
  hasHours: true,
};

test("a complete business lacks nothing", () => {
  assert.deepEqual(missingBusinessParts(complete), []);
});

test("each part is missed by itself and named in the fixed order", () => {
  const without: Record<(typeof businessGaps)[number], Partial<CompletenessFacts>> = {
    address: { addressLine: null },
    mapPoint: { latitude: null, longitude: null },
    cover: { hasCover: false },
    logo: { hasLogo: false },
    phone: { contactPhone: null },
    description: { description: "   " },
    hours: { hasHours: false },
    subcategory: { subcategoryId: null },
  };
  for (const gap of businessGaps)
    assert.deepEqual(missingBusinessParts({ ...complete, ...without[gap] }), [gap], gap);
  assert.deepEqual(
    missingBusinessParts({
      addressLine: null,
      city: null,
      latitude: null,
      longitude: null,
      contactPhone: null,
      description: null,
      subcategoryId: null,
      categoryHasSubcategories: true,
      hasLogo: false,
      hasCover: false,
      hasHours: false,
    }),
    [...businessGaps],
  );
  // Every part has a name, and no name is the word for a moderation warning.
  for (const gap of businessGaps) {
    assert.ok(businessGapLabel[gap].length > 2);
    assert.doesNotMatch(businessGapLabel[gap], /opomen/i);
  }
});

test("an address is the street and the place, a point is a real pair, zero is a point", () => {
  assert.deepEqual(missingBusinessParts({ ...complete, city: null }), ["address"]);
  assert.deepEqual(missingBusinessParts({ ...complete, city: " " }), ["address"]);
  assert.deepEqual(missingBusinessParts({ ...complete, latitude: 0, longitude: 0 }), []);
  assert.deepEqual(missingBusinessParts({ ...complete, longitude: null }), ["mapPoint"]);
  assert.deepEqual(missingBusinessParts({ ...complete, latitude: "44.5" }), ["mapPoint"]);
});

test("a main category without subcategories asks for none", () => {
  assert.deepEqual(
    missingBusinessParts({ ...complete, subcategoryId: null, categoryHasSubcategories: false }),
    [],
  );
});

test("the directory's own answer is read the same way: pictures, hours and the category tree", () => {
  const categories = [
    { id: "main", parentId: null },
    { id: "sub", parentId: "main" },
    { id: "bare", parentId: null },
  ];
  const business = {
    addressLine: "Primjer ulica 1",
    city: "Tuzla",
    latitude: 44.54,
    longitude: 18.67,
    contactPhone: "+387 61 000 000",
    description: "Izmišljena djelatnost.",
    categoryId: "main",
    subcategoryId: null,
    media: { logo: null, cover: { kind: "cover" } },
    details: { hours: null },
  };
  assert.deepEqual(completenessOfBusiness(business, categories), ["logo", "hours", "subcategory"]);
  assert.deepEqual(
    completenessOfBusiness(
      {
        ...business,
        categoryId: "bare",
        media: { logo: { kind: "logo" }, cover: { kind: "cover" } },
        details: { hours: [] },
      },
      categories,
    ),
    [],
  );
  // Without the media and details parts of the answer, both are simply missing.
  assert.deepEqual(
    completenessOfBusiness({ ...business, media: undefined, details: undefined }, categories),
    ["cover", "logo", "hours", "subcategory"],
  );
});
