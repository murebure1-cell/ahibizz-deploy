import assert from "node:assert/strict";
import test from "node:test";
import type { PersonalProfile } from "../src/lib/people";
import {
  completionChanged,
  completionDraft,
  completionFields,
  missingProfileParts,
  skillProblem,
} from "../src/lib/profile-completion";

const profile: PersonalProfile = {
  id: "osoba-1",
  version: 4,
  name: "Selma K.",
  birthDate: "1990-05-01",
  city: null,
  countryCode: "BA",
  bio: null,
  skills: [],
  workStatus: "employed",
  photoVersion: null,
  coverVersion: null,
  canCustomizeCover: false,
  verified: false,
  platformFounder: false,
  platformAdministrator: false,
};

test("the guided flow is offered for what the profile still lacks", () => {
  assert.deepEqual(missingProfileParts(profile), ["bio", "city", "skills"]);
  assert.deepEqual(missingProfileParts({ bio: "Krojačica.", city: "  ", skills: ["Šivanje"] }), [
    "city",
  ]);
  assert.deepEqual(
    missingProfileParts({ bio: "Krojačica.", city: "Zenica", skills: ["Šivanje"] }),
    [],
  );
});

test("the flow saves only its three parts and leaves the rest of the profile as saved", () => {
  const draft = {
    bio: "  Krojačica iz Zenice.  ",
    city: " Zenica ",
    skills: ["Šivanje", " Kroj "],
  };
  assert.deepEqual(completionFields(profile, draft), {
    name: "Selma K.",
    birthDate: "1990-05-01",
    city: "Zenica",
    countryCode: "BA",
    bio: "Krojačica iz Zenice.",
    skills: ["Šivanje", "Kroj"],
    workStatus: "employed",
  });
  // An emptied field is saved as not given, never as an empty text.
  assert.deepEqual(
    completionFields(
      { ...profile, bio: "Staro", city: "Tuzla" },
      { bio: " ", city: "", skills: [] },
    ),
    { ...completionFields(profile, draft), bio: null, city: null, skills: [] },
  );
});

test("an untouched flow has nothing to write", () => {
  const saved = { ...profile, bio: "Krojačica.", city: "Zenica", skills: ["Šivanje"] };
  assert.equal(completionChanged(saved, completionDraft(saved)), false);
  assert.equal(completionChanged(saved, { ...completionDraft(saved), city: "Zenica " }), false);
  assert.equal(completionChanged(saved, { ...completionDraft(saved), city: "Tuzla" }), true);
  assert.equal(
    completionChanged(saved, { ...completionDraft(saved), skills: ["Šivanje", "Kroj"] }),
    true,
  );
});

test("skills follow the profile's own rules: 40 characters, no repeats, fifteen at most", () => {
  assert.equal(skillProblem([], "Šivanje"), null);
  assert.equal(skillProblem([], "a".repeat(41)), "long");
  assert.equal(skillProblem(["Šivanje"], " šivanje "), "duplicate");
  assert.equal(
    skillProblem(
      Array.from({ length: 15 }, (_, index) => `Vještina ${index}`),
      "Nova",
    ),
    "full",
  );
});
