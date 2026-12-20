import assert from "node:assert/strict";
import test from "node:test";
import { dotQuestionMax } from "../src/lib/home-dot";
import { dotQuestionsToday, readDotQuestion } from "../src/server/dot/http";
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

test("Dot's count today is the account's own window and stops at the limit", async () => {
  const rows = new Map([["dot:member", { count: 31, startedMs: "1000000" }]]);
  const db = {
    async query(_text: string, values: unknown[] = []) {
      const row = rows.get(values[0] as string);
      return { rows: row ? [row] : [] };
    },
  };
  const at = () => 1_000_000 + 3_600_000;
  assert.deepEqual(await dotQuestionsToday(db, "member", at), {
    asked: 30,
    limit: 30,
    remaining: 0,
    resetAfterSeconds: 23 * 3600,
  });
  assert.deepEqual(await dotQuestionsToday(db, "other", at), {
    asked: 0,
    limit: 30,
    remaining: 30,
    resetAfterSeconds: 0,
  });
  assert.equal((await dotQuestionsToday(db, "member", () => 1_000_000 + 86_400_000)).asked, 0);
});
