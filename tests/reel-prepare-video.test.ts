import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { convertedSize, fitsAsIs } from "../src/components/reels/prepare-video";

const phone = {
  mp4: true,
  videoCodec: "avc",
  audioCodec: "aac",
  width: 1080,
  height: 1920,
  tracks: 2,
};

test("only an MP4 with H.264 up to 1920 px and AAC or no sound goes unchanged", () => {
  assert.equal(fitsAsIs(phone), true);
  assert.equal(fitsAsIs({ ...phone, audioCodec: null, tracks: 1 }), true);
  for (const other of [
    { videoCodec: "hevc" }, // Samsung "high efficiency", iPhone
    { width: 2160, height: 3840 }, // 4K
    { mp4: false }, // MOV
    { audioCodec: "opus" },
    { tracks: 3 },
  ])
    assert.equal(fitsAsIs({ ...phone, ...other }), false, JSON.stringify(other));
});

test("a converted video keeps its aspect with the longest side at most 1280 px", () => {
  assert.deepEqual(convertedSize(2160, 3840), { height: 1280 });
  assert.deepEqual(convertedSize(3840, 2160), { width: 1280 });
  assert.deepEqual(convertedSize(720, 1280), {});
});

test("the web form takes any phone video and prepares it before sending", () => {
  const form = readFileSync("src/components/reels/ReelManager.tsx", "utf8");
  assert.match(form, /accept="video\/\*"/);
  assert.match(form, /await prepareReelVideo\(source, setProgress\)/);
});
