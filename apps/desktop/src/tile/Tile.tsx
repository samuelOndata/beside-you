// The small tile that appears under text the user selected in another app: Explain, or Ask…
// It fades away by itself if ignored.
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { t, useLanguage } from "../lib/i18n";

const SHOW_FOR_MS = 6000;

export function Tile() {
  useLanguage();
  const [shown, setShown] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const hovering = useRef(false);

  const hide = () => {
    window.clearTimeout(timer.current);
    setShown(false);
    void invoke("hide_tile").catch(() => {});
  };
  const hideLater = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!hovering.current) hide();
    }, SHOW_FOR_MS);
  };

  useEffect(() => {
    const unlisten = listen("tile-show", () => {
      setShown(true);
      hideLater();
    });
    return () => {
      window.clearTimeout(timer.current);
      void unlisten.then((off) => off());
    };
  }, []);

  const choose = (explain: boolean) => {
    window.clearTimeout(timer.current);
    setShown(false);
    void invoke("tile_choose", { explain }).catch(() => {});
  };

  return (
    <div
      className={`card tile${shown ? " shown" : ""}`}
      onMouseEnter={() => (hovering.current = true)}
      onMouseLeave={() => {
        hovering.current = false;
        hideLater();
      }}
    >
      <button className="primary" onClick={() => choose(true)}>
        {t("Explain")}
      </button>
      <button className="text-link" onClick={() => choose(false)}>
        {t("Ask…")}
      </button>
    </div>
  );
}
