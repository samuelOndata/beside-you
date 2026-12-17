import { afterEach, describe, expect, it } from "vitest";
import { FR, setLanguage, t } from "../i18n";
import { initialState, statusText } from "../notchState";

afterEach(() => setLanguage("en"));

describe("i18n", () => {
  it("speaks English by default and fills in values", () => {
    expect(t("Step {n} of {total}", { n: 2, total: 4 })).toBe("Step 2 of 4");
  });

  it("switches Halo's words to French", () => {
    setLanguage("fr");
    expect(t("Step {n} of {total}", { n: 2, total: 4 })).toBe("Étape 2 sur 4");
    expect(statusText({ ...initialState, connected: true })).toBe("pour demander");
    expect(t("A phrase with no translation")).toBe("A phrase with no translation");
  });

  it("falls back to English for an unknown language", () => {
    expect(setLanguage("de")).toBe("en");
  });

  it("keeps every value placeholder in the French phrases", () => {
    for (const [en, fr] of Object.entries(FR)) {
      const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      expect(names(fr), en).toBe(names(en));
    }
  });
});
