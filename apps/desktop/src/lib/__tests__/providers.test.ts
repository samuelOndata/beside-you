import { describe, expect, it } from "vitest";
import { PROVIDERS, keyWarning, providerInfo } from "../providers";

describe("providers", () => {
  it("lists the free local model first", () => {
    expect(PROVIDERS.map((p) => p.name)).toEqual(["ollama", "claude", "openai", "gemini"]);
    expect(providerInfo("nope").name).toBe("ollama");
  });

  it("says nothing about a key that looks right", () => {
    expect(keyWarning("claude", "sk-ant-api03-abc")).toBeNull();
    expect(keyWarning("openai", "sk-proj-abc")).toBeNull();
    expect(keyWarning("gemini", "AIzaSyabc")).toBeNull();
    expect(keyWarning("claude", "")).toBeNull();
  });

  it("spots a key pasted into the wrong box", () => {
    expect(keyWarning("openai", "sk-ant-api03-abc")).toBe("This looks like a key for Claude.");
    expect(keyWarning("claude", "AIzaSyabc")).toBe("This looks like a key for Gemini.");
    expect(keyWarning("claude", "sk-proj-abc")).toBe("This looks like a key for OpenAI.");
    expect(keyWarning("claude", "abc123")).toBe("Claude keys usually start with sk-ant-");
    expect(keyWarning("gemini", "sk ant")).toBe("Paste just the key, without spaces.");
  });
});
