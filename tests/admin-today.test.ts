import assert from "node:assert/strict";
import test from "node:test";
import { adminMenu } from "../src/lib/admin-navigation";
import { adminItemCount, adminLists, adminQueues, readAdminNow } from "../src/lib/admin-today";

const queues = Object.keys(adminQueues).map((id, index) => ({
  id,
  count: index + 1,
  oldestAt: null,
}));
const lists = Object.fromEntries(adminLists.map((id) => [id, 7]));

test("every queue adds to one item of the menu, and Danas to all of them", () => {
  const { counts } = readAdminNow({ queues, lists, problems: 0 });
  const total = queues.reduce((sum, row) => sum + row.count, 0);
  assert.equal(adminItemCount(counts, "today"), total);
  const items = adminMenu.filter((item) => item.id !== "today");
  assert.equal(
    items.reduce((sum, item) => sum + adminItemCount(counts, item.id), 0),
    total,
  );
  // "Više" of the phone stands for the three items without a place in its dock.
  assert.equal(
    adminItemCount(counts, "more"),
    items.slice(3).reduce((sum, item) => sum + adminItemCount(counts, item.id), 0),
  );
});

test("a missing or malformed number is an error, never a zero", () => {
  const good = { queues, lists, problems: 2 };
  assert.equal(readAdminNow(good).problems, 2);
  assert.throws(() => readAdminNow({ ...good, queues: queues.slice(1) }));
  assert.throws(() => readAdminNow({ ...good, queues: [{ id: "accounts", count: -1 }] }));
  assert.throws(() => readAdminNow({ ...good, lists: { ...lists, investors: "3" } }));
  assert.throws(() => readAdminNow({ queues, lists }));
  assert.throws(() => readAdminNow(null));
});
