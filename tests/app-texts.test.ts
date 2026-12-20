import assert from "node:assert/strict";
import test from "node:test";
import { appText, appTextId } from "../src/lib/app-texts";
import { communityRules } from "../src/lib/community-rules";
import { helpTopicContent, matchHelpTopic } from "../src/lib/help-center";
import { bosnian } from "../src/lib/i18n/translate";

test("the app's terms of use are the community rules, and licences list packages", () => {
  assert.equal(appTextId("uslovi"), "uslovi");
  assert.equal(appTextId("privatnost"), null);
  const terms = appText("uslovi", bosnian);
  assert.deepEqual(terms.paragraphs, communityRules);
  assert.equal(terms.title, "Uslovi korištenja");
  const licences = appText("licence", bosnian);
  assert.ok(licences.items?.some((item) => item.name === "React Native"));
});

test("Članarina is answered with the website, and the Play edition gets no link to pay", () => {
  assert.equal(matchHelpTopic("Gdje plaćam članarinu?"), "clanarina");
  assert.match(helpTopicContent("clanarina").answer, /ahibizz\.com/);
  const play = helpTopicContent("clanarina", true);
  assert.deepEqual(play.links, []);
  assert.doesNotMatch(play.answer, /ahibizz\.com|webu|plaća/);
  assert.notEqual(matchHelpTopic("Kolika je plaća radnika?"), "clanarina");
});
