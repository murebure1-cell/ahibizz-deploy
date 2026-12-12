"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { VisualDesign } from "../../lib/visual-design";
import type { VisualDesignState } from "../../server/visual-design-store";
import { AdminScreen, Pills } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { useT } from "../i18n/LocaleProvider";
import { designerFramePath } from "./AppProviders";
import { frameChannel } from "./simulator";
import styles from "./visual-designer.module.css";

/** The simulator draws a 390 px phone; the frame shows it at its own width. */
const phoneWidth = 390;

function PhoneFrame({
  title,
  design,
  dark,
}: {
  title: string;
  design: VisualDesign;
  dark: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(284 / phoneWidth);
  const send = useCallback(() => {
    frame.current?.contentWindow?.postMessage(
      {
        channel: frameChannel,
        type: "update",
        dark,
        screen: "home",
        inspect: false,
        selected: "home-hero",
        design,
      },
      window.location.origin,
    );
  }, [design, dark]);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (
        event.source === frame.current?.contentWindow &&
        event.origin === window.location.origin &&
        event.data?.channel === frameChannel &&
        event.data.type === "ready"
      )
        send();
    }
    window.addEventListener("message", receive);
    send();
    return () => window.removeEventListener("message", receive);
  }, [send]);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) setScale(entry.contentRect.width / phoneWidth);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className={styles.phone}>
      <iframe
        ref={frame}
        src={designerFramePath}
        title={title}
        tabIndex={-1}
        sandbox="allow-scripts allow-same-origin"
        onLoad={send}
        style={{ transform: `scale(${scale})` }}
      />
    </div>
  );
}

/**
 * Pregled izgleda (prototype v5 "sadrzaj/izgled-pregled"): the saved working draft beside the
 * published look, on the home screen, in either theme. It only shows; nothing is saved here.
 */
export function DesignCompare({ initial }: { initial: VisualDesignState }) {
  const t = useT();
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const dark = theme === "dark";
  return (
    <AdminScreen title={t("Pregled izgleda")}>
      <div className={kit.toolbar}>
        <Pills
          label={t("Tema pregleda")}
          value={theme}
          onChange={setTheme}
          items={[
            { id: "light", label: t("Svijetla tema") },
            { id: "dark", label: t("Tamna tema") },
          ]}
        />
        <p className={kit.quiet}>{t("Pregled ne mijenja ništa. Izmjene praviš u Izgled.")}</p>
      </div>
      <div className={styles.compare}>
        <figure className={styles.figure}>
          <PhoneFrame title={t("Radni nacrt")} design={initial.draft} dark={dark} />
          <figcaption className={styles.caption}>{t("Radni nacrt")}</figcaption>
        </figure>
        <figure className={styles.figure}>
          <PhoneFrame
            title={t("Trenutno objavljeni izgled")}
            design={initial.published}
            dark={dark}
          />
          <figcaption className={styles.caption}>{t("Trenutno objavljeni izgled")}</figcaption>
        </figure>
      </div>
    </AdminScreen>
  );
}
