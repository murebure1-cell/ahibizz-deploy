import assert from "node:assert/strict";
import test from "node:test";
import {
  galleryInOrder,
  galleryMoveTarget,
  galleryOrderAfterArranging,
  galleryOrderWithNew,
  moveInGallery,
  namesGallery,
  placeInGallery,
  readGalleryOrder,
} from "../src/lib/gallery-order";

test("an order is a list of places 1 to 8 without repeats; anything else is refused", () => {
  for (const order of [[], [1], [3, 1, 2], [8, 7, 6, 5, 4, 3, 2, 1]])
    assert.deepEqual(readGalleryOrder(order), order);
  const given = [2, 1];
  const read = readGalleryOrder(given);
  given.push(3);
  assert.deepEqual(read, [2, 1]);
  for (const invalid of [
    null,
    undefined,
    "1,2",
    { 0: 1, length: 1 },
    [0],
    [9],
    [-1],
    [1.5],
    ["1"],
    [1, 1],
    [1, null],
    [[1]],
    [1, 2, 3, 4, 5, 6, 7, 8, 1],
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
  ])
    assert.equal(readGalleryOrder(invalid), null, JSON.stringify(invalid));
});

test("an empty order reads the gallery by place, as before; unnamed places follow the named", () => {
  assert.deepEqual(galleryInOrder([], [3, 1, 2]), [1, 2, 3]);
  assert.deepEqual(galleryInOrder([3, 1], [1, 2, 3, 4]), [3, 1, 2, 4]);
  // A place the order names but the gallery no longer holds leaves no gap.
  assert.deepEqual(galleryInOrder([5, 3, 8, 1], [1, 3]), [3, 1]);
  assert.deepEqual(galleryInOrder([2, 1], [1, 1, 2]), [2, 1]);
  assert.deepEqual(galleryInOrder([2, 1], []), []);
});

test("a sent order must name exactly the gallery's photos, each once", () => {
  assert.equal(namesGallery([3, 1, 2], [1, 2, 3]), true);
  assert.equal(namesGallery([], []), true);
  for (const [order, places] of [
    [
      [1, 2],
      [1, 2, 3],
    ],
    [
      [1, 2, 3, 4],
      [1, 2, 3],
    ],
    [
      [1, 2, 4],
      [1, 2, 3],
    ],
    [
      [1, 1, 2],
      [1, 2, 3],
    ],
    [[1], []],
  ] as const)
    assert.equal(namesGallery(order, places), false, JSON.stringify([order, places]));
});

test("a new photo goes to the end, also into a place that an earlier order still names", () => {
  assert.deepEqual(galleryOrderWithNew([], [1, 2, 4], 3), [1, 2, 4, 3]);
  assert.deepEqual(galleryOrderWithNew([4, 2, 1], [1, 2, 4], 3), [4, 2, 1, 3]);
  // Place 5 was emptied while the order still named it first.
  assert.deepEqual(galleryOrderWithNew([5, 1, 2], [1, 2], 5), [1, 2, 5]);
  assert.deepEqual(galleryOrderWithNew([], [], 1), [1]);
  assert.deepEqual(galleryOrderWithNew([2, 1], [1, 2, 2, 1], 3), [2, 1, 3]);
});

test("arranging keeps an approved photo that waits for removal public, after the arranged ones", () => {
  // The owner sees 1, 3 and 4; photo 2 is still public until its removal is reviewed.
  assert.deepEqual(galleryOrderAfterArranging([1, 2, 3, 4], [4, 1, 3], [1, 2, 3]), [4, 1, 3, 2]);
  assert.deepEqual(galleryOrderAfterArranging([], [2, 1], [1, 2]), [2, 1]);
  // Two hidden photos keep the order they had between themselves.
  assert.deepEqual(galleryOrderAfterArranging([6, 5, 1, 2], [2, 1], [1, 2, 5, 6]), [2, 1, 6, 5]);
});

test("forward is one step to the start, back one step to the end, first all the way", () => {
  const order = [4, 2, 7, 1];
  assert.deepEqual(moveInGallery(order, 7, "forward"), [4, 7, 2, 1]);
  assert.deepEqual(moveInGallery(order, 7, "back"), [4, 2, 1, 7]);
  assert.deepEqual(moveInGallery(order, 7, "first"), [7, 4, 2, 1]);
  assert.deepEqual(moveInGallery(order, 1, "first"), [1, 4, 2, 7]);
  assert.deepEqual(order, [4, 2, 7, 1]);
  // Nothing to do at the ends, for a photo that is not there, or in a gallery of one.
  assert.equal(moveInGallery(order, 4, "forward"), null);
  assert.equal(moveInGallery(order, 4, "first"), null);
  assert.equal(moveInGallery(order, 1, "back"), null);
  assert.equal(moveInGallery(order, 5, "forward"), null);
  assert.equal(moveInGallery([3], 3, "back"), null);
  assert.equal(galleryMoveTarget(2, 4, "forward"), 1);
  assert.equal(galleryMoveTarget(2, 4, "back"), 3);
  assert.equal(galleryMoveTarget(2, 4, "first"), 0);
  for (const [index, total] of [
    [-1, 4],
    [4, 4],
    [0.5, 4],
    [0, 0],
  ] as const)
    assert.equal(galleryMoveTarget(index, total, "back"), null);
});

test("a photo dropped at a position takes it and the rest close the gap", () => {
  assert.deepEqual(placeInGallery([1, 2, 3, 4], 1, 3), [2, 3, 4, 1]);
  assert.deepEqual(placeInGallery([1, 2, 3, 4], 4, 1), [1, 4, 2, 3]);
  for (const [slot, position] of [
    [2, 1],
    [5, 0],
    [1, -1],
    [1, 4],
    [1, 1.5],
  ] as const)
    assert.equal(placeInGallery([1, 2, 3, 4], slot, position), null);
});
