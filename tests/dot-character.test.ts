import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const component = read("components/brand/DotCharacter.tsx");
const css = read("components/brand/dot-character.module.css");
const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
const motion = read("app/motion.css");

/** Every source file under src, for the robot's absence. */
function sources(dir: URL): URL[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const url = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
    if (entry.isDirectory()) return sources(url);
    return /\.(tsx?|css)$/.test(entry.name) ? [url] : [];
  });
}

test("Dot has every mood the owner asked for, each drawn in its stylesheet", () => {
  const moods = component.match(/export const dotMoods = \[([\s\S]*?)\] as const/)?.[1] ?? "";
  const names = [...moods.matchAll(/"(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual(names, [
    "idle",
    "greet",
    "think",
    "answer",
    "happy",
    "success",
    "confused",
    "sad",
    "listen",
    "sleep",
  ]);
  for (const name of names.filter((name) => name !== "idle"))
    assert.match(plain, new RegExp(`data-mood="${name}"`), name);
  // Thinking circles three small dots instead of the typing dots; the confused eyes differ.
  assert.match(plain, /data-mood="think"\] \.sats \{\s*display: inline/);
  assert.match(plain, /data-mood="confused"\] \.eyeL \.open \{\s*scale: 0\.74/);
  assert.match(plain, /data-mood="confused"\] \.eyeR \.open \{\s*scale: 1\.24/);
  // Listening follows the caret when it is told where it is, and reads along otherwise.
  assert.match(plain, /var\(--dot-look-x, 0\) var\(--dot-look-y, 0\)/);
  assert.match(plain, /data-mood="listen"\]:not\(\[data-look\]\) \.look/);
  // Answering bounces lightly and opens its mouth (the sheet's talking mouth).
  assert.match(
    component,
    /<ellipse className=\{styles\.talk\} cx="0" cy="13" rx="4\.6" ry="3\.2" \/>/,
  );
  assert.match(plain, /data-mood="answer"\] \.talk \{\s*display: inline/);
  assert.match(plain, /animation: dot-answer var\(--motion-dot-answer\)/);
});

test("in a conversation Dot answers as its bubbles come, and the greeting hands over at once", () => {
  // DotLoop draws the answering Dot and shows it while its bubbles come in (bot-bubble-1 and 3).
  assert.match(component, /mood="answer" className=\{cx\(styles\.layer, styles\.answerLayer\)\}/);
  const answer = plain.match(/@keyframes dot-loop-answer \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(answer, /1\.5%,\s*8% \{\s*opacity: 1/);
  assert.match(answer, /25%,\s*30\.5% \{\s*opacity: 1/);
  // The greeting leaves in one short step, so two of Dot's poses are never seen at once.
  assert.match(motion, /--motion-dot-after: 80ms;/);
  for (const name of ["dot-hello", "dot-hello-seen"])
    assert.match(plain, new RegExp(`@keyframes ${name} \\{\\s*0%,\\s*96% \\{`), name);
});

test("Dot is the logo's full stop: the same accent body and the same graphite eyes", () => {
  assert.match(
    plain,
    /\.skin \{\s*fill: var\(--dot-skin, var\(--logo-accent, var\(--ui-accent\)\)\)/,
  );
  assert.match(plain, /\.open \{\s*fill: var\(--logo-dot-eye\)/);
  // The approved sheet: body radius 40, eyes 5.2 by 7.6 set 13 apart.
  assert.match(component, /<circle className=\{styles\.skin\} r="40" \/>/);
  assert.match(component, /rx="5\.2" ry="7\.6"/);
  assert.match(component, /<Eye x=\{-13\} side="l" \/>/);
  assert.match(component, /<Eye x=\{13\} side="r" \/>/);
});

test("Dot is decorative and needs no script", () => {
  assert.doesNotMatch(component, /"use client"|useState|useEffect/);
  assert.match(component, /aria-hidden="true"\s+focusable="false"/);
  assert.match(
    component,
    /className=\{cx\(styles\.loop, className\)\} style=\{box\} aria-hidden="true"/,
  );
});

test("Dot moves only by tokens and only transform and opacity", () => {
  assert.doesNotMatch(plain, /(?<![\w.-])(?!0m?s\b)\d+(\.\d+)?m?s\b/, "a literal duration");
  assert.doesNotMatch(plain, /cubic-bezier|#[0-9a-f]{3,8}\b|rgb\(/i, "a literal value");
  for (const [, body = ""] of plain.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g))
    for (const [, property] of body.matchAll(/^\s*([a-z-]+):/gm))
      assert.ok(
        ["translate", "scale", "rotate", "opacity", "animation-timing-function"].includes(
          property ?? "",
        ),
        property,
      );
  for (const [, token] of plain.matchAll(/var\((--(?:motion-dot|dot-ease|dot-after)[\w-]*)\)/g))
    assert.match(motion, new RegExp(`${token}:`), token);
});

test("under reduced motion Dot never hops or sways, and keeps its expression", () => {
  const reduce = plain.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/)?.[1];
  assert.ok(reduce);
  for (const part of [".body", ".shadow", ".sats", ".ring", ".loop *"])
    assert.ok(reduce.includes(part), part);
  assert.match(reduce, /animation: none/);
  // The hops and the mood loop are written only for people who welcome motion.
  const welcome = [...plain.matchAll(/@media \(prefers-reduced-motion: no-preference\) \{/g)];
  assert.equal(welcome.length, 2);
  for (const name of ["dot-greet", "dot-success", "dot-happy", "dot-loop-think"]) {
    const uses = plain.split(`animation: ${name} `).length - 1;
    const named = plain.split(`${name} var(`).length - 1;
    assert.ok(uses + named >= 1, name);
  }
});

test("the robot is gone, and the fifth version's landing page draws no character", () => {
  for (const file of [
    "AhiRobot.tsx",
    "SisterRobot.tsx",
    "ahi-robot.module.css",
    "AhiBotSection.tsx",
  ])
    assert.ok(!existsSync(new URL(`../src/components/landing/${file}`, import.meta.url)), file);
  for (const url of sources(new URL("../src/", import.meta.url)))
    assert.doesNotMatch(
      readFileSync(url, "utf8"),
      /AhiRobot|SisterRobot|AhiHead|--ahi-|Ahi bot/,
      url.pathname,
    );
  // The prototype of the fifth version (owner, 2026-12-11: "1:1") shows AhiDot by its sample
  // conversation and Za sestre by two plain boxes; neither draws Dot. The clip that drew it is
  // no longer on the page but keeps it, and the character stays for the app's own screens.
  assert.doesNotMatch(read("components/landing/LandingDot.tsx"), /DotLoop|DotCharacter/);
  assert.doesNotMatch(read("components/landing/LandingSisters.tsx"), /DotLoop|DotCharacter/);
  assert.match(
    read("components/landing/LandingClip.tsx"),
    /<DotLoop className=\{styles\.dotDraw\} \/>/,
  );
  // The sister's scarf takes the scarf tokens; the panel itself does not move, and Dot stands
  // still where asked: its "still" rule is as specific as the moods' own and comes after them.
  assert.match(plain, /\.scarf \{\s*fill: var\(--ui-scarf\)/);
  assert.doesNotMatch(read("components/landing/landing-sisters.module.css"), /animation/);
  const still = plain.indexOf(".dot.still[data-mood] *");
  assert.ok(still > plain.lastIndexOf('.dot[data-mood="sleep"] .zs .zSmall'), "still comes last");
});
