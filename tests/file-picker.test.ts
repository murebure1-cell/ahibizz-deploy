import assert from "node:assert/strict";
import test from "node:test";
import { filePickerClosed, filePickerOpen, watchFilePicker } from "../src/lib/file-picker";

// A stand-in for a photo input: the browser's own events reach the watcher with it as target.
class FakeInput extends EventTarget {
  constructor(readonly type: string) {
    super();
  }
}

test("a photo picker counts as open from its click until a choice, a cancel or the page's return", () => {
  const globals = globalThis as { HTMLInputElement?: unknown };
  const before = globals.HTMLInputElement;
  globals.HTMLInputElement = FakeInput;
  try {
    const photo = new FakeInput("file");
    watchFilePicker(photo as unknown as Document);
    assert.equal(filePickerOpen(), false);
    photo.dispatchEvent(new Event("click"));
    assert.equal(filePickerOpen(), true, "the picker's blur must not conceal the form");
    photo.dispatchEvent(new Event("change"));
    assert.equal(filePickerOpen(), false);
    photo.dispatchEvent(new Event("click"));
    photo.dispatchEvent(new Event("cancel"));
    assert.equal(filePickerOpen(), false);
    photo.dispatchEvent(new Event("click"));
    filePickerClosed();
    assert.equal(filePickerOpen(), false);
  } finally {
    globals.HTMLInputElement = before;
  }
});
