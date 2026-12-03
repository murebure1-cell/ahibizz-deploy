import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  communityPage,
  communityVision,
  ecosystemPage,
  headquartersAssets,
} from "../src/lib/landing";

const root = join(import.meta.dirname, "..");
const source = (path: string) => readFileSync(join(root, path), "utf8");

test("'Naša vizija' stands on AHI zajednica only, as a plan with the owner's words", () => {
  assert.equal(communityPage.vision, communityVision);
  assert.equal(ecosystemPage.vision, undefined);
  assert.equal(communityVision.title, "Naša vizija");
  assert.match(communityVision.text, /jedno veliko udruženje čiji se članovi međusobno pomažu/);
  assert.match(communityVision.text, /Allahovom dozvolom, jednog dana će se to ostvariti\./);
  assert.match(communityVision.text, /Ovo su naši planovi, a ti možeš biti dio njih\./);
  assert.equal(communityVision.spacesTitle, "Šta planiramo u sjedištu");
  assert.deepEqual(
    communityVision.spaces.map((space) => space.title),
    [
      "Kancelarije za pregovore",
      "Kancelarije za članove",
      "Konferencijske sale",
      "Prostorije za savjetodavne i poslovne razgovore",
      "Coworking prostor",
      "Sala za edukacije i radionice",
      "Prostor za namaz",
      "Kafeterija i snack bar",
      "Teniski teren",
      "Stolni tenis",
      "Parking",
    ],
  );
  assert.equal(communityVision.cta, "Budi dio zajednice");
});

test("the vision says it is a concept, that no money is collected, and names no financing", () => {
  assert.equal(
    communityVision.note,
    "Prikaz je idejno rješenje, a ne projekat u izgradnji. Za sjedište sada ne prikupljamo novac.",
  );
  // Everything but the note, which is the one place that may say "novac", and only to deny it.
  const { note: _note, ...rest } = communityVision;
  const said = JSON.stringify(rest);
  assert.doesNotMatch(said, /članarin|paket|pretplat|uplat|donacij|donir|novac|novca|KM\b|BAM/i);
  assert.doesNotMatch(said, /fond|ulaganj|ulaž|investir|dobit|zarad|kamat|prinos|garan|povrat/i);
  assert.doesNotMatch(communityVision.note, /članarin|paket|uplat|donacij|fond/i);
});

test("three.js is reached only through the viewer, which loads when the picture is near", () => {
  const importsThree = /from\s+["']three(?:\/[^"']*)?["']|import\(\s*["']three/;
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(join(root, dir))) {
      const path = `${dir}/${name}`;
      if (statSync(join(root, path)).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name)) files.push(path);
    }
  };
  walk("src");
  assert.deepEqual(
    files.filter((path) => importsThree.test(source(path))),
    ["src/components/landing/vision/headquarters-scene.ts"],
  );
  // The scene is imported by the viewer alone, and the viewer only through next/dynamic.
  const sceneUsers = files.filter((path) =>
    /from\s+["']\.\/headquarters-scene["']/.test(source(path)),
  );
  assert.deepEqual(sceneUsers, ["src/components/landing/vision/HeadquartersViewer.tsx"]);
  const viewerStatic = files.filter((path) =>
    /from\s+["'][^"']*HeadquartersViewer["']/.test(source(path)),
  );
  assert.deepEqual(viewerStatic, []);
  const model = source("src/components/landing/vision/HeadquartersModel.tsx");
  assert.match(
    model,
    /dynamic<ViewerProps>\(\s*\(\) => import\("\.\/HeadquartersViewer"\)\.catch\(\(\) => \(\{ default: ViewerUnavailable \}\)\),\s*\{ ssr: false/,
  );
  // The viewer is rendered only once the frame is within 400px of the screen.
  assert.match(model, /rootMargin: NEAR/);
  assert.match(model, /const NEAR = "400px 0px"/);
  assert.match(model, /\{near && <HeadquartersViewer /);
  // The page and the landing component stay free of it.
  for (const path of [
    "src/app/(front)/zajednica/page.tsx",
    "src/components/landing/AhiPage.tsx",
    "src/components/landing/vision/CommunityVisionSection.tsx",
  ]) {
    assert.doesNotMatch(source(path), importsThree, path);
    assert.doesNotMatch(source(path), /headquarters-scene|HeadquartersViewer/, path);
  }
});

test("the model, its decoder and the two posters are served from public/3d", () => {
  const publicFile = (url: string) => join(root, "public", url);
  const model = readFileSync(publicFile(headquartersAssets.model));
  assert.equal(model.subarray(0, 4).toString("latin1"), "glTF");
  assert.equal(model.length, headquartersAssets.modelBytes);
  for (const file of ["draco_decoder.wasm", "draco_wasm_wrapper.js"]) {
    assert.ok(statSync(publicFile(`${headquartersAssets.decoder}${file}`)).size > 10_000, file);
  }
  for (const poster of [headquartersAssets.poster, headquartersAssets.posterPhone]) {
    const bytes = readFileSync(publicFile(poster));
    assert.equal(bytes.subarray(8, 12).toString("latin1"), "WEBP", poster);
    assert.ok(bytes.length < 150_000, poster);
  }
  assert.equal(communityVision.model.poster.src, headquartersAssets.poster);
  assert.equal(communityVision.model.poster.phoneSrc, headquartersAssets.posterPhone);
  assert.ok(communityVision.model.poster.alt.length > 40);
});

test("the model starts by itself, with no button and no size written", () => {
  const model = source("src/components/landing/vision/HeadquartersModel.tsx");
  const viewer = source("src/components/landing/vision/HeadquartersViewer.tsx");
  assert.doesNotMatch(model, /<dialog|showModal|onClick/);
  const labels = JSON.stringify(communityVision.model);
  assert.doesNotMatch(labels, /\bMB\b|megabajt|Pogledaj 3D/i);
  assert.doesNotMatch(viewer, /megabytes|labels\.progress/);
  // The drive runs at once unless the visitor asked for less motion.
  assert.match(viewer, /start: still \? "ugao" : "tour"/);
  // Off the screen or in a hidden tab nothing is drawn.
  assert.match(viewer, /made\.setPaused\(!onScreen \|\| document\.hidden\)/);
  assert.match(viewer, /addEventListener\("visibilitychange", pause\)/);
  assert.match(viewer, /removeEventListener\("visibilitychange", pause\)/);
  // In the page the wheel scrolls the page and a vertical swipe scrolls it on a phone.
  const scene = source("src/components/landing/vision/headquarters-scene.ts");
  assert.match(scene, /controls\.enableZoom = false;/);
  assert.match(scene, /controls\.enableZoom = freeZoom \|\| event\.ctrlKey \|\| event\.metaKey;/);
  assert.match(scene, /canvas\.style\.touchAction = "pan-y";/);
  // A swipe the page takes leaves the drive running: only a clear sideways drag stops it.
  assert.match(scene, /if \(dx < 10 \|\| dx <= dy\) return;/);
});

test("a device without WebGL or a lost viewer chunk gets a message, never a broken page", () => {
  const viewer = source("src/components/landing/vision/HeadquartersViewer.tsx");
  assert.match(viewer, /try \{\s*made = createHeadquartersScene\(/);
  assert.match(viewer, /setStatus\("unsupported"\)/);
  assert.match(viewer, /labels\.unsupported/);
  // The picture stays under the note: the viewer never removes it.
  assert.doesNotMatch(viewer, /poster/);
  assert.equal(communityVision.model.unsupported, "Tvoj uređaj ne može prikazati 3D model.");
  // Live announcements only for a message that changes once, not for each progress tick.
  assert.doesNotMatch(viewer, /className=\{styles\.loading\} role="status"/);
  assert.doesNotMatch(viewer, /<nav[\s>]/);
  assert.equal(communityVision.model.tour, "Vožnja oko zgrade");
  assert.equal(communityVision.model.views.ugao, "Preko ugla");
  const scene = source("src/components/landing/vision/headquarters-scene.ts");
  assert.match(scene, /canvas\.addEventListener\("keydown", onKeyDown\)/);
  assert.match(scene, /canvas\.removeEventListener\("keydown", onKeyDown\)/);
  assert.match(scene, /outputPass\.dispose\(\)/);
});
