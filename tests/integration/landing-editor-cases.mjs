import assert from "node:assert/strict";
import sharp from "sharp";
import { defaultLandingDoc } from "../../src/lib/landing-editor.ts";
import { createLandingEditorStore } from "../../src/server/landing-editor-store.ts";

/**
 * The landing editor (2026-12-08) on the directory suite's isolated schema: only the
 * administration reads or writes it, a second tab cannot overwrite a newer draft, a new text is
 * translated and stored unchecked (his own translations stay), publishing keeps a version and a
 * version comes back as the draft. Run while `owner` still holds the administrator's role.
 */
export async function testLandingEditor(t, { auth, pool, owner, member }) {
  const key = "Djelatnosti muslimana i muslimanki, na jednom mjestu.";
  const asked = [];
  const store = createLandingEditorStore(auth, pool, {
    allowedTexts: () => new Set([key]),
    allowedImages: () => new Set(["/preview/service.webp"]),
    translate: async (built, bs) => {
      asked.push([built, bs]);
      return {
        en: "Muslim businesses, together.",
        de: "Muslimische Betriebe.",
        tr: "",
        ar: "أعمال",
      };
    },
  });
  await t.test(
    "landing editor: owner only, revision fenced, texts translated, versions",
    async () => {
      await assert.rejects(store.read(member.headers), (error) => error.status === 403);
      await assert.rejects(
        store.setText(member.headers, 0, key, "Novi naslov."),
        (error) => error.status === 403,
      );
      assert.equal(asked.length, 0, "nothing is sent out for someone who may not edit");
      const start = (await store.read(owner.headers)).state;
      assert.equal(start.revision, 0);
      assert.deepEqual(start.draft, defaultLandingDoc());

      const moved = defaultLandingDoc();
      moved.sections.reverse();
      moved.sections[0].hidden = true;
      let state = await store.save(owner.headers, 0, moved);
      assert.equal(state.revision, 1);
      await assert.rejects(store.save(owner.headers, 0, moved), (error) => error.status === 409);
      await assert.rejects(
        store.save(owner.headers, 1, { ...moved, sections: moved.sections.slice(1) }),
        (error) => error.status === 400,
      );
      await assert.rejects(
        store.setText(owner.headers, 1, "Nije tekst naslovne.", "Bilo šta."),
        (error) => error.status === 400,
      );

      state = await store.setText(owner.headers, 1, key, "  Novi naslov za sve.  ");
      assert.deepEqual(asked, [[key, "Novi naslov za sve."]]);
      const text = state.draft.texts[key];
      assert.equal(text.bs, "Novi naslov za sve.");
      assert.deepEqual(
        Object.keys(text.translations).sort(),
        ["ar", "de", "en"],
        "empty tr is left out",
      );
      assert.ok(Object.values(text.translations).every((item) => !item.checked && !item.manual));

      // His own German stays when the Bosnian changes again; it waits for his look once more.
      const mine = structuredClone(state.draft);
      mine.texts[key].translations.de = { text: "Mein eigener Satz.", checked: true, manual: true };
      state = await store.save(owner.headers, state.revision, mine);
      state = await store.setText(owner.headers, state.revision, key, "Treći naslov.");
      assert.equal(state.draft.texts[key].translations.de.text, "Mein eigener Satz.");
      assert.equal(state.draft.texts[key].translations.de.checked, false);
      assert.equal(state.draft.texts[key].translations.en.text, "Muslim businesses, together.");

      const live = (
        await pool.query(
          "SELECT value->'published' AS p FROM platform_settings WHERE key='landing.editor'",
        )
      ).rows[0].p;
      assert.deepEqual(live, defaultLandingDoc(), "nothing is live before publishing");
      state = await store.publish(owner.headers, state.revision);
      assert.deepEqual(state.published, state.draft);
      assert.equal(state.history.length, 1);
      const firstVersion = state.history[0].at;

      // The built text sent back removes his change; publishing again keeps both versions.
      state = await store.setText(owner.headers, state.revision, key, key);
      assert.equal(state.draft.texts[key], undefined);
      state = await store.publish(owner.headers, state.revision);
      assert.equal(state.history.length, 2);
      state = await store.restore(owner.headers, state.revision, firstVersion);
      assert.equal(state.draft.texts[key].bs, "Treći naslov.");
      assert.equal(state.published.texts[key], undefined, "restoring changes only the draft");
      await assert.rejects(
        store.restore(owner.headers, state.revision, "2000-01-01T00:00:00.000Z"),
        (error) => error.status === 404,
      );
      // The page as built comes back as the draft too, and the restored version again after it.
      state = await store.restore(owner.headers, state.revision, "built");
      assert.deepEqual(state.draft, defaultLandingDoc());
      state = await store.restore(owner.headers, state.revision, firstVersion);

      // A picture: any real image is made WebP and put at its place; anything else is refused.
      const png = await sharp({
        create: { width: 3000, height: 2000, channels: 3, background: "#7be3b7" },
      })
        .png()
        .toBuffer();
      const place = "/preview/service.webp";
      // Refused for the role and not for the picture, which is therefore never decoded.
      for (const picture of [png, new Uint8Array([1, 2, 3])])
        await assert.rejects(
          store.uploadImage(member.headers, state.revision, place, picture),
          (error) => error.status === 403,
        );
      await assert.rejects(
        store.uploadImage(owner.headers, state.revision, "/preview/other.webp", png),
        (error) => error.status === 400,
      );
      await assert.rejects(
        store.uploadImage(owner.headers, state.revision, place, new Uint8Array([1, 2, 3])),
        (error) => error.status === 400 && error.code === "INVALID_IMAGE",
      );
      state = await store.uploadImage(owner.headers, state.revision, place, png);
      const id = state.draft.images[place];
      const stored = (
        await pool.query("SELECT width,height,bytes FROM landing_image WHERE id=$1", [id])
      ).rows[0];
      assert.deepEqual([stored.width, stored.height], [1600, 1067]);
      assert.equal(stored.bytes.subarray(8, 12).toString(), "WEBP");
      // A colour that would not read is refused; one that reads is kept.
      await assert.rejects(
        store.save(owner.headers, state.revision, {
          ...state.draft,
          theme: { light: "#9be7c4", dark: null },
        }),
        (error) => error.status === 400,
      );
      state = await store.save(owner.headers, state.revision, {
        ...state.draft,
        theme: { light: "#1d4ed8", dark: null },
      });
      assert.equal(state.draft.theme.light, "#1d4ed8");
    },
  );
}
