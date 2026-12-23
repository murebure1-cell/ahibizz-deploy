import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { readBytes, readFlatJson, readJson, readText } from "../src/server/flat-json";

const refuse = (code: string) => () => {
  throw new Error(code);
};
const post = (body: BodyInit | null) =>
  new Request("https://fixture.invalid/api", { method: "POST", body, duplex: "half" } as never);

test("a body is given up at its limit, without waiting for its end", async () => {
  let sent = 0;
  const endless = () =>
    new ReadableStream({
      pull(controller) {
        sent++;
        controller.enqueue(new Uint8Array(1000).fill(32));
      },
    });
  await assert.rejects(readText(post(endless()), 4000, refuse("TOO_LARGE")), /TOO_LARGE/);
  assert.ok(sent < 20, `${sent} kB were read`);
  sent = 0;
  await assert.rejects(
    readFlatJson(post(endless()), refuse("INVALID"), refuse("TOO_LARGE")),
    /TOO_LARGE/,
  );
  assert.ok(sent < 10, `${sent} kB were read`);
});

test("the limit of a text counts characters, as the routes always did", async () => {
  for (const letter of ["a", "č", "€"]) {
    assert.equal(await readText(post(letter.repeat(4000)), 4000), letter.repeat(4000));
    await assert.rejects(readText(post(letter.repeat(4001)), 4000), RangeError);
  }
  assert.equal(await readText(post(null), 4000), "");
  await assert.rejects(readFlatJson(post(null), refuse("INVALID"), refuse("X")), /INVALID/);
});

test("no interface reads a whole body before it looks at its size", () => {
  const read = ["src/app/api", "src/server"].flatMap((root) =>
    readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts"))
      .map((name) => join(root, name)),
  );
  assert.ok(read.length > 300);
  assert.deepEqual(
    read.filter((name) => /\brequest\.(text|json)\(\)/.test(readFileSync(name, "utf8"))),
    [],
  );
  assert.deepEqual(
    read.filter((name) => /\brequest\.body\?\.getReader\(\)/.test(readFileSync(name, "utf8"))),
    [join("src", "server", "flat-json.ts")],
  );
});

test("a body said to be too large is refused before any of it is read", async () => {
  let sent = 0;
  const body = new ReadableStream({ pull: () => void sent++ }, { highWaterMark: 0 });
  const headers = { "content-length": "101" };
  const request = new Request("https://fixture.invalid/api", {
    method: "POST",
    headers,
    body,
    duplex: "half",
  } as never);
  await assert.rejects(readBytes(request, 100, refuse("TOO_LARGE")), /TOO_LARGE/);
  assert.equal(sent, 0);
});

test("JSON is read within its limit, and a command may not say a key twice", async () => {
  const read = (body: string, max = 100) =>
    readJson(post(body), max, refuse("INVALID"), refuse("TOO_LARGE"));
  assert.deepEqual(await read('{"a":1}'), { a: 1 });
  assert.deepEqual(await read('{"a":1,"a":2}'), { a: 2 });
  for (const wrong of ["", "{", "[1,]"]) await assert.rejects(read(wrong), /INVALID/);
  await assert.rejects(read('{"a":1}', 6), /TOO_LARGE/);
  const command = (body: string, max?: number) =>
    readFlatJson(post(body), refuse("INVALID"), refuse("TOO_LARGE"), max);
  await assert.rejects(command('{"a":1,"a":2}'), /INVALID/);
  await assert.rejects(command('{"a":1}', 6), /TOO_LARGE/);
});
