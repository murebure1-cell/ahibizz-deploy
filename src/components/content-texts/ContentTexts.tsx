"use client";

import { useState } from "react";
import { happenedOn } from "../../lib/admin-content";
import { contentBack } from "../../lib/admin-navigation";
import { contentSearchKey } from "../../lib/content-hub";
import {
  type ContentText,
  leftBehind,
  readTextPage,
  readTextView,
  textFilterIds,
  textFilters,
  textListPath,
  textsPerPage,
  textViewQuery,
  wordsNow,
} from "../../lib/content-texts";
import { translatedLocales } from "../../lib/landing-editor";
import { AdminPager, AdminScreen, AdminState } from "../admin/AdminScreen";
import { useAdminResource } from "../admin/admin-data";
import { useListView } from "../admin/list-view";
import { PanelChips, PanelItem, PanelList, PanelSearch, panel } from "../ui/Panel";
import { TextEditor } from "./TextEditor";

/** What stands at the end of a text's row: that it was changed, or what its change still lacks. */
export function textState(text: ContentText, now: Date) {
  if (leftBehind(text.changed).length > 0)
    return (
      <span className={panel.tone} data-tone="warn">
        bez prijevoda
      </span>
    );
  return text.updatedAt && `izmijenjeno ${happenedOn(text.updatedAt, now)}`;
}

/** "Prijevodi": every text of the website, found by any of its words in any language. */
export function ContentTexts({ accountId }: { accountId: string }) {
  const { view, show, words, setWords } = useListView(readTextView, textListPath);
  const query = textViewQuery(view);
  const texts = useAdminResource(
    accountId,
    `/api/admin/tekstovi${query ? `?${query}` : ""}`,
    "texts",
    readTextPage,
  );
  const [open, setOpen] = useState<ContentText | null>(null);
  const now = new Date();
  const asked = contentSearchKey(view.q);
  const data = texts.data;
  return (
    <AdminScreen
      title="Prijevodi"
      back={contentBack}
      lead="Riječi web stranice na pet jezika. Aplikacija na telefonu ima svoje tekstove, a emailovi se ovdje ne mijenjaju."
      tools={
        <PanelSearch
          label="Traži tekst"
          placeholder="Riječi sa stranice"
          value={words}
          onChange={setWords}
        />
      }
    >
      <PanelChips
        label="Koji tekstovi"
        chips={textFilterIds.map((id) => ({
          id,
          label: textFilters[id],
          count: data?.counts[id],
        }))}
        value={view.show}
        onChange={(next) => show({ show: next })}
      />
      <TextEditor
        accountId={accountId}
        title="Tekst na webu"
        text={open}
        onClose={() => setOpen(null)}
        onChanged={texts.reload}
      />
      <AdminState of={texts} rows={5} />
      {data && (
        <>
          <div aria-busy={texts.loading}>
            {data.rows.length > 0 ? (
              <PanelList>
                {data.rows.map((text) => {
                  const said = wordsNow(text);
                  // The translation the search found, otherwise English.
                  const found = translatedLocales.find(
                    (locale) => asked && contentSearchKey(said[locale]).includes(asked),
                  );
                  return (
                    <PanelItem
                      key={text.built.bs}
                      title={said.bs}
                      sub={<bdi>{said[found ?? "en"]}</bdi>}
                      end={textState(text, now)}
                      onClick={() => setOpen(text)}
                    />
                  );
                })}
              </PanelList>
            ) : (
              <p className={panel.empty}>
                {view.q
                  ? `Nema teksta sa „${view.q}”.`
                  : view.show === "izmijenjeni"
                    ? "Nijedan tekst nije izmijenjen."
                    : "Sve je prevedeno."}
              </p>
            )}
          </div>
          <AdminPager
            page={view.page}
            size={textsPerPage}
            total={data.counts[view.show]}
            onPage={(page) => show({ page })}
          />
          <p className={panel.note}>
            Pravila zajednice nisu na spisku, jer ih članovi prihvataju po verziji. Na naslovnoj
            važe riječi iz uređivača „Web stranica”.
          </p>
        </>
      )}
    </AdminScreen>
  );
}
