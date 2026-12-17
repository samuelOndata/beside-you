// English or French, for Halo's words, its answers, listening and its voice.
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { LANGUAGES, setLanguage, t } from "../lib/i18n";
import type { SettingsView } from "./SettingsPopover";

type Props = { settings: SettingsView; onChange: (s: SettingsView) => void };

export function LanguageChoice({ settings, onChange }: Props) {
  async function choose(language: string) {
    const next = await invoke<SettingsView>("set_preferences", { language }).catch(() => ({
      ...settings,
      language,
    }));
    setLanguage(next.language);
    onChange(next);
    void emit("language", next.language); // the overlay and the tile follow
  }

  return (
    <span className="segmented" role="radiogroup" aria-label={t("Language")}>
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          role="radio"
          aria-checked={settings.language === l.code}
          className={settings.language === l.code ? "on" : ""}
          onClick={() => void choose(l.code)}
        >
          {l.label}
        </button>
      ))}
    </span>
  );
}
