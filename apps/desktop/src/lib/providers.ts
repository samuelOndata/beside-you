// Who answers: the free model on this computer, or a cloud model with the user's own key.
// Keys are kept by the Rust side in the OS keychain; here we only know whether one is saved.
import { invoke } from "@tauri-apps/api/core";
import type { UseProviderMessage } from "./protocol";
import { t } from "./i18n";

export type ProviderName = "ollama" | "claude" | "openai" | "gemini";

export type ProviderInfo = {
  name: ProviderName;
  label: string;
  blurb: string;
  /** Where to make a key. */
  keyPage?: string;
  /** How a key starts, to catch one pasted into the wrong box. */
  keyPrefix?: string;
};

export const PROVIDERS: ProviderInfo[] = [
  { name: "ollama", label: "On this computer", blurb: "Free and private. Nothing leaves your computer." },
  {
    name: "claude",
    label: "Claude",
    blurb: "Anthropic's models. Paid by your own key.",
    keyPage: "https://console.anthropic.com/settings/keys",
    keyPrefix: "sk-ant-",
  },
  {
    name: "openai",
    label: "OpenAI",
    blurb: "GPT models. Paid by your own key.",
    keyPage: "https://platform.openai.com/api-keys",
    keyPrefix: "sk-",
  },
  {
    name: "gemini",
    label: "Gemini",
    blurb: "Google's models. Paid by your own key.",
    keyPage: "https://aistudio.google.com/apikey",
    keyPrefix: "AIza",
  },
];

export const providerInfo = (name: string): ProviderInfo => PROVIDERS.find((p) => p.name === name) ?? PROVIDERS[0];

/** Which cloud providers have a key saved. */
export type KeyStatus = Partial<Record<ProviderName, boolean>>;

/** A gentle warning when a key looks like it belongs to another provider. */
export function keyWarning(name: ProviderName, key: string): string | null {
  const k = key.trim();
  if (!k) return null;
  if (/\s/.test(k)) return t("Paste just the key, without spaces.");
  const info = providerInfo(name);
  const mine = info.keyPrefix ?? "";
  const other = PROVIDERS.find(
    (p) =>
      p.name !== name &&
      p.keyPrefix &&
      k.startsWith(p.keyPrefix) &&
      (!k.startsWith(mine) || p.keyPrefix.length > mine.length),
  );
  if (other) return t("This looks like a key for {name}.", { name: other.label });
  if (mine && !k.startsWith(mine)) return t("{name} keys usually start with {prefix}", { name: info.label, prefix: mine });
  return null;
}

type Config = { name: ProviderName; key: string | null; model: string | null };

/** The message that tells the backend who answers, with the key read from the keychain. */
export async function providerMessage(check = false): Promise<UseProviderMessage> {
  const config = await invoke<Config>("provider_config").catch(
    (): Config => ({ name: "ollama", key: null, model: null }),
  );
  return { type: "provider", name: config.name, key: config.key, model: config.model, check };
}
