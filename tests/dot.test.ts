import assert from "node:assert/strict";
import test from "node:test";
import { dotQuestionMax } from "../src/lib/home-dot";
import { readDotQuestion } from "../src/server/dot/http";
import { readDotAnswer } from "../src/server/dot/model";

test("Dot takes one question of a sane length and nothing else", () => {
  assert.equal(
    readDotQuestion({ question: "  halal   restoran u Tuzli " }),
    "halal restoran u Tuzli",
  );
  assert.equal(readDotQuestion({ question: "" }), null);
  assert.equal(readDotQuestion({ question: "a".repeat(dotQuestionMax + 1) }), null);
  assert.equal(readDotQuestion({ question: "a", system: "b" }), null);
  assert.equal(readDotQuestion({ question: 5 }), null);
  assert.equal(readDotQuestion("question"), null);
});

test("Dot shows only an answer of the expected shape", () => {
  assert.deepEqual(
    readDotAnswer('{"answer":" Otvaram pretragu. ","topic":"","search":"halal  restoran Tuzla"}'),
    { answer: "Otvaram pretragu.", topic: null, search: "halal restoran Tuzla" },
  );
  assert.deepEqual(readDotAnswer('{"answer":"Ovako.","topic":"rezervacije","search":""}'), {
    answer: "Ovako.",
    topic: "rezervacije",
    search: null,
  });
  // A topic the app does not have is dropped, not linked.
  assert.equal(readDotAnswer('{"answer":"x","topic":"izmisljeno","search":""}')?.topic, null);
  assert.equal(readDotAnswer('{"answer":"","topic":"","search":""}'), null);
  assert.equal(readDotAnswer("not json"), null);
  assert.equal(readDotAnswer('"text"'), null);
});
