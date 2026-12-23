"use client";

import { useState } from "react";
import { contentBack } from "../../lib/admin-navigation";
import { type ContentText, readHelpTexts, wordsNow } from "../../lib/content-texts";
import { AdminScreen, AdminState } from "../admin/AdminScreen";
import { useAdminResource } from "../admin/admin-data";
import { PanelGroup, PanelItem } from "../ui/Panel";
import { textState } from "./ContentTexts";
import { TextEditor } from "./TextEditor";

/** "Pitanja i odgovori": what the help page (/pomoc) asks and answers, in its order. */
export function HelpTexts({ accountId }: { accountId: string }) {
  const topics = useAdminResource(
    accountId,
    "/api/admin/tekstovi/pitanja",
    "topics",
    readHelpTexts,
  );
  const [open, setOpen] = useState<{ title: string; text: ContentText } | null>(null);
  const now = new Date();
  const item = (title: string, text: ContentText) => (
    <PanelItem
      title={wordsNow(text).bs}
      sub={title}
      end={textState(text, now)}
      onClick={() => setOpen({ title, text })}
    />
  );
  return (
    <AdminScreen
      title="Pitanja i odgovori"
      back={contentBack}
      lead="Stranica Pomoć na webu, redom kojim stoji na njoj. Aplikacija na telefonu ima svoje tekstove."
    >
      <TextEditor
        accountId={accountId}
        title={open?.title ?? "Pitanje"}
        text={open?.text ?? null}
        onClose={() => setOpen(null)}
        onChanged={topics.reload}
      />
      <AdminState of={topics} rows={5} />
      {topics.data?.map((topic) => (
        <PanelGroup key={topic.id} title={topic.label}>
          {item("Pitanje", topic.question)}
          {item("Odgovor", topic.answer)}
        </PanelGroup>
      ))}
    </AdminScreen>
  );
}
