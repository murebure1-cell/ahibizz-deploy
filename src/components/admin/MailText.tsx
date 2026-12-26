"use client";

import { type FocusEvent, type Ref, useEffect, useImperativeHandle, useRef } from "react";
import { mailField } from "../../lib/mailbox";
import styles from "./mailbox.module.css";

export type MailTextHandle = {
  /** Puts a field where the caret stands, or at the end. */
  field: (name: string) => void;
  focus: () => void;
};

function fieldNode(name: string, atom: boolean) {
  const node = document.createElement("span");
  node.className = styles.field ?? "";
  node.dataset.field = name;
  node.textContent = name;
  if (atom) node.contentEditable = "false";
  else node.tabIndex = 0;
  return node;
}
/** The words as nodes: never as markup, whoever wrote them. */
function nodes(text: string, atoms: boolean): Node[] {
  const list: Node[] = [];
  let from = 0;
  for (const match of text.matchAll(mailField)) {
    if (match.index > from) list.push(document.createTextNode(text.slice(from, match.index)));
    list.push(fieldNode(match[1] as string, atoms));
    from = match.index + match[0].length;
  }
  if (from < text.length) list.push(document.createTextNode(text.slice(from)));
  return list;
}
function written(parent: Node): string {
  let text = "";
  for (const node of parent.childNodes) {
    if (node instanceof Text) text += node.data;
    else if (node instanceof HTMLBRElement) text += "\n";
    else if (node instanceof HTMLElement && node.dataset.field && node.dataset.filled === undefined)
      text += `{{${node.dataset.field}}}`;
    else text += (node instanceof HTMLDivElement && text ? "\n" : "") + written(node);
  }
  return text.replace(/\u00a0/g, " ");
}

/**
 * The text of a letter or a template. A field of a template stands in it in yellow; a tap selects
 * it whole, and what is typed takes its place. With `atoms` (the template's own editor) a field
 * is one sign that is only put in or deleted. `initial` is read once: another text is another key.
 */
export function MailText({
  initial,
  label,
  placeholder,
  atoms = false,
  locked = false,
  onChange,
  ref,
}: {
  initial: string;
  label: string;
  placeholder?: string;
  atoms?: boolean;
  /** On its way out: nothing typed now would go with it. */
  locked?: boolean;
  onChange: (text: string) => void;
  ref?: Ref<MailTextHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  /** Where the caret stood when another control took the focus. */
  const place = useRef<Range | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the first text is put in.
  useEffect(() => {
    box.current?.replaceChildren(...nodes(initial, atoms));
  }, []);
  function changed() {
    const element = box.current;
    if (!element) return;
    // A browser leaves a line break behind in an emptied text, and the hint would not come back.
    if (!element.textContent) element.replaceChildren();
    if (!atoms)
      for (const node of element.querySelectorAll<HTMLElement>("[data-field]:not([data-filled])")) {
        const name = node.dataset.field ?? "";
        const now = node.textContent ?? "";
        if (now === name) continue;
        // Typed at its edge: the new letters belong beside the field, which still waits.
        if (now.startsWith(name)) {
          const rest = document.createTextNode(now.slice(name.length));
          node.textContent = name;
          node.after(rest);
          getSelection()?.collapse(rest, rest.length);
        } else if (now.endsWith(name)) {
          node.before(now.slice(0, now.length - name.length));
          node.textContent = name;
        } else if (now) node.dataset.filled = "";
        else node.remove();
      }
    onChange(written(element));
  }
  function choose(target: EventTarget) {
    const field = (target as Element).closest?.("[data-field]:not([data-filled])");
    if (field && !atoms) getSelection()?.selectAllChildren(field);
  }
  useImperativeHandle(ref, () => ({
    focus: () => box.current?.focus(),
    field(name) {
      const element = box.current;
      if (!element) return;
      const selection = getSelection();
      const range = place.current;
      const node = fieldNode(name, atoms);
      if (range && element.contains(range.commonAncestorContainer)) {
        range.deleteContents();
        range.insertNode(node);
      } else element.append(node);
      element.focus();
      selection?.setPosition(
        node.parentNode,
        [...(node.parentNode?.childNodes ?? [])].indexOf(node) + 1,
      );
      changed();
    },
  }));
  return (
    // biome-ignore lint/a11y/useSemanticElements: a textarea cannot show the fields to fill.
    <div
      ref={box}
      className={styles.text}
      contentEditable={locked ? "false" : "plaintext-only"}
      suppressContentEditableWarning
      role="textbox"
      tabIndex={0}
      aria-multiline="true"
      aria-label={label}
      data-placeholder={placeholder}
      onInput={changed}
      onClick={(event) => choose(event.target)}
      onKeyDown={() => {}}
      onBlur={() => {
        const selection = getSelection();
        if (selection?.rangeCount) place.current = selection.getRangeAt(0).cloneRange();
      }}
      onFocus={(event: FocusEvent) => choose(event.target)}
    />
  );
}
