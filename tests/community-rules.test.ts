import assert from "node:assert/strict";
import test from "node:test";
import { isContribution } from "../src/server/community-rules";

test("Play rules govern publishing, uploads and direct messages, while reading and safety actions remain available", () => {
  for (const [method, path] of [
    ["PATCH", "/api/people/me"],
    ["PUT", "/api/people/me/photo"],
    ["PUT", "/api/business-media/mine/eden/gallery"],
    ["PUT", "/api/reviews/businesses/eden/own"],
    ["PUT", "/api/reviews/photos"],
    ["POST", "/api/messaging/threads/abc/messages"],
    ["PUT", "/api/messaging/threads/abc/image"],
    ["PUT", "/api/business-menu/eden/file"],
    ["POST", "/api/directory/mine"],
    ["POST", "/api/directory/mine/eden/publish"],
    ["POST", "/api/stays/owner/eden"],
    ["POST", "/api/jobs/profile"],
    ["POST", "/api/jobs/businesses/eden"],
    ["POST", "/api/jobs/ads/oglas"],
    ["POST", "/api/partnerships/saradnja/rating"],
    ["POST", "/api/rentals/owner/eden"],
  ] as const)
    assert.equal(isContribution(method, path), true, path);
  for (const [method, path] of [
    ["GET", "/api/messaging/threads/abc/messages"],
    ["DELETE", "/api/reviews/businesses/eden/own"],
    ["DELETE", "/api/reviews/photos"],
    ["PUT", "/api/reviews/photos/1"],
    ["DELETE", "/api/people/me/photo"],
    ["PUT", "/api/business-menu/eden"],
    ["POST", "/api/support-requests"],
    ["POST", "/api/jobs/ads/oglas/apply"],
    ["POST", "/api/partnerships/saradnja/confirm"],
    ["POST", "/api/partnerships/businesses/eden"],
    ["POST", "/api/jobs/ads/oglas/close"],
    ["POST", "/api/jobs/applications/prijava/decline"],
    ["POST", "/api/connections/abc/block"],
    ["POST", "/api/messaging/threads/abc/read"],
    ["POST", "/api/booking/mine/abc/cancel"],
    ["POST", "/api/directory/mine/eden/archive"],
    ["POST", "/api/reviews/businesses/eden/withdraw"],
    ["PATCH", "/api/directory/review/eden"],
  ] as const)
    assert.equal(isContribution(method, path), false, path);
});
