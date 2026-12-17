// Who answers: the free model on this computer, or Claude, OpenAI or Gemini with the user's
// own key. Used in the settings card and on the last page of the welcome.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ProviderMessage } from "../lib/protocol";
import { PROVIDERS, keyWarning, providerInfo, type KeyStatus, type ProviderName } from "../lib/providers";
import type { SettingsView } from "./SettingsPopover";

type Props = {
  settings: SettingsView;
  onChange: (s: SettingsView) => void;
  /** Tell the backend who answers now (reading the key from the keychain) and get its reply. */
  applyProvider: (check: boolean) => Promise<ProviderMessage | null>;
};

const who = (name: ProviderName) => (name === "ollama" ? "The model on this computer" : providerInfo(name).label);

type Status = { kind: "busy" | "ok" | "error"; text: string } | null;

/** The bar's window doesn't take keys until asked, so ask before typing in a box. */
const takeKeys = () => void getCurrentWindow().setFocus().catch(() => {});

export function ProviderSettings({ settings, onChange, applyProvider }: Props) {
  const [keys, setKeys] = useState<KeyStatus>({});
  // The provider whose details are open; starts on the one in use.
  const [open, setOpen] = useState<ProviderName>(settings.ai_provider);
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const [showModel, setShowModel] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  useEffect(() => {
    void invoke<KeyStatus>("api_keys").then(setKeys).catch(() => {});
  }, []);

  useEffect(() => {
    setKey("");
    setModel(settings.ai_models[open] ?? "");
    setShowModel(Boolean(settings.ai_models[open]));
  }, [open]);

  const info = providerInfo(open);
  const inUse = settings.ai_provider;
  const hasKey = open === "ollama" || Boolean(keys[open]);
  const warning = keyWarning(open, key);

  /** Switch to `name`, check it works, and go back to the previous one if it doesn't. */
  async function use(name: ProviderName, modelName?: string) {
    const previous = settings.ai_provider;
    setStatus({ kind: "busy", text: name === "ollama" ? "Switching…" : "Checking the key…" });
    try {
      const next = await invoke<SettingsView>("set_provider", { provider: name, model: modelName ?? null });
      const reply = await applyProvider(true);
      if (reply && !reply.ok) {
        onChange(await invoke<SettingsView>("set_provider", { provider: previous, model: null }));
        await applyProvider(false);
        setStatus({ kind: "error", text: reply.message ?? "That didn't work." });
        return;
      }
      onChange(next);
      setStatus({
        kind: "ok",
        text: reply ? `${who(name)} answers from now on.` : "Saved. It takes effect once Halo is connected.",
      });
    } catch (e) {
      setStatus({ kind: "error", text: String(e) });
    }
  }

  async function saveKey() {
    try {
      setKeys(await invoke<KeyStatus>("set_api_key", { provider: open, key }));
      setKey("");
      await use(open, model);
    } catch (e) {
      setStatus({ kind: "error", text: String(e) });
    }
  }

  async function removeKey() {
    try {
      setKeys(await invoke<KeyStatus>("set_api_key", { provider: open, key: "" }));
      onChange(await invoke<SettingsView>("get_settings"));
      await applyProvider(false);
      setStatus({ kind: "ok", text: "Key removed from this computer." });
    } catch (e) {
      setStatus({ kind: "error", text: String(e) });
    }
  }

  return (
    <div className="providers">
      <div role="radiogroup" aria-label="Who answers" className="provider-list">
        {PROVIDERS.map((p) => (
          <button
            key={p.name}
            role="radio"
            aria-checked={open === p.name}
            className={`provider-choice${open === p.name ? " open" : ""}`}
            onClick={() => {
              setStatus(null);
              setOpen(p.name);
            }}
          >
            <span className="radio-dot" />
            <span className="provider-label">{p.label}</span>
            {inUse === p.name ? (
              <span className="tag on">In use</span>
            ) : p.name !== "ollama" && keys[p.name] ? (
              <span className="tag">Key saved</span>
            ) : p.name === "ollama" ? (
              <span className="tag">Free</span>
            ) : null}
          </button>
        ))}
      </div>

      <p className="sub">{info.blurb}</p>

      {open !== "ollama" && !hasKey && (
        <form
          className="key-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (key.trim()) void saveKey();
          }}
        >
          <div className="question">
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={`Paste your ${info.label} API key`}
              aria-label={`${info.label} API key`}
              autoComplete="off"
              spellCheck={false}
                onMouseDown={takeKeys}
            />
            <button className="primary" type="submit" disabled={!key.trim() || status?.kind === "busy"}>
              Save
            </button>
          </div>
          {warning && <p className="helper small">{warning}</p>}
          {info.keyPage && (
            <p className="helper small">
              Make one at <span className="selectable">{info.keyPage.replace("https://", "")}</span>
            </p>
          )}
        </form>
      )}

      {open !== "ollama" && hasKey && (
        <div className="key-saved">
          <p className="helper small">Your key is kept in this computer's keychain.</p>
          {showModel ? (
            <form
              className="question"
              onSubmit={(e) => {
                e.preventDefault();
                void use(open, model);
              }}
            >
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Model (empty for the default)"
                aria-label="Model name"
                spellCheck={false}
                onMouseDown={takeKeys}
              />
            </form>
          ) : null}
          <div className="actions">
            {inUse !== open && (
              <button className="primary" disabled={status?.kind === "busy"} onClick={() => void use(open, model)}>
                Use {info.label}
              </button>
            )}
            {inUse === open && showModel && (
              <button className="primary" disabled={status?.kind === "busy"} onClick={() => void use(open, model)}>
                Save model
              </button>
            )}
            {!showModel && (
              <button className="text-link" onClick={() => setShowModel(true)}>
                Choose model
              </button>
            )}
            <span className="spacer" style={{ flex: 1 }} />
            <button className="text-link" onClick={() => void removeKey()}>
              Remove key
            </button>
          </div>
        </div>
      )}

      {open === "ollama" && inUse !== "ollama" && (
        <div className="actions">
          <button className="primary" disabled={status?.kind === "busy"} onClick={() => void use("ollama")}>
            Use the free local model
          </button>
        </div>
      )}

      {inUse !== "ollama" && (
        <p className="helper small">
          When you ask, your question and a screenshot go to {providerInfo(inUse).label}. Your voice is still turned
          into text on this computer.
        </p>
      )}

      {status && (
        <p className={status.kind === "error" ? "error-text" : status.kind === "ok" ? "saved-text" : "helper small"}>
          {status.text}
        </p>
      )}
    </div>
  );
}
