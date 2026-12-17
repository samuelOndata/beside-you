// The first-run welcome, under the bar: who Orbit is and which language to speak, the talk key,
// and where answers come from (free on this computer, or the user's own key). Three short
// pages; it can be skipped.
import { useState } from "react";
import { keycaps } from "../lib/hotkey";
import { t } from "../lib/i18n";
import type { ProviderMessage } from "../lib/protocol";
import { LoopIcon } from "./icons";
import { LanguageChoice } from "./LanguageChoice";
import { ProviderSettings } from "./ProviderSettings";
import type { SettingsView } from "./SettingsPopover";

type Props = {
  settings: SettingsView;
  onChange: (s: SettingsView) => void;
  applyProvider: (check: boolean) => Promise<ProviderMessage | null>;
  /** Close the welcome for good. */
  onDone: () => void;
};

const PAGES = 3;

export function Welcome({ settings, onChange, applyProvider, onDone }: Props) {
  const [page, setPage] = useState(0);
  const [addKey, setAddKey] = useState(false);
  const keys = keycaps(settings.hotkey);

  return (
    <section className="card popover welcome" aria-label={t("Welcome to Halo")}>
      {page === 0 && (
        <div>
          <h2>{t("Hi, I'm Orbit 👋")}</h2>
          <p className="sub">
            {t(
              "I live in Halo, up here at the edge of your screen. When something on your screen is confusing, ask me: I explain it out loud, sketch it on a whiteboard, or point at where to click.",
            )}
          </p>
          <p className="sub">{t("I only look when you ask, and I never click or type for you.")}</p>
          <div className="row welcome-language">
            <span>{t("Which language should I speak?")}</span>
            <span className="spacer" />
            <LanguageChoice settings={settings} onChange={onChange} />
          </div>
        </div>
      )}

      {page === 1 && (
        <div className="welcome-key">
          <h2>{t("Hold the talk key to ask")}</h2>
          <span className="keycaps large">
            {keys.map((k) => (
              <kbd key={k} className="keycap">
                {k}
              </kbd>
            ))}
          </span>
          <p className="sub">
            {t("Hold {keys}, say your question, then let go. If you'd rather not speak, let go and type it.", {
              keys: keys.join(" + "),
            })}
          </p>
          <p className="sub with-icon">
            <span className="state-icon red">
              <LoopIcon />
            </span>
            <span>{t("To ask about one exact thing, draw a quick loop around it while you hold the keys.")}</span>
          </p>
          <p className="sub">{t("Esc stops me at any time. You can change the key in settings.")}</p>
        </div>
      )}

      {page === 2 && (
        <div>
          <h2>{t("Where answers come from")}</h2>
          {addKey ? (
            <ProviderSettings settings={settings} onChange={onChange} applyProvider={applyProvider} />
          ) : (
            <>
              <p className="sub">
                {t("I think on this computer, for free, with Ollama. Nothing you ask leaves your computer.")}
              </p>
              <p className="sub">
                {t(
                  "If you have a Claude, OpenAI or Gemini API key, you can add it for quicker, sharper answers. This is optional, and you can do it later in settings.",
                )}
              </p>
            </>
          )}
        </div>
      )}

      <div className="actions">
        <span className="progress" aria-label={t("Page {n} of {total}", { n: page + 1, total: PAGES })}>
          {Array.from({ length: PAGES }, (_, i) => (
            <i key={i} className={i <= page ? "on" : ""} />
          ))}
        </span>
        <span className="spacer" style={{ flex: 1 }} />
        {page === 2 && !addKey && (
          <button className="text-link" onClick={() => setAddKey(true)}>
            {t("Add a key")}
          </button>
        )}
        {page < PAGES - 1 ? (
          <>
            <button className="text-link" onClick={onDone}>
              {t("Skip")}
            </button>
            <button className="primary" onClick={() => setPage(page + 1)} autoFocus>
              {t("Next")}
            </button>
          </>
        ) : (
          <button className="primary" onClick={onDone}>
            {t("Start")}
          </button>
        )}
      </div>
    </section>
  );
}
