import { describe, expect, it } from "vitest";
import { keycaps, shortcutFromEvent } from "../hotkey";

const press = (code: string, mods: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe("talk key", () => {
  it("turns a key press into a shortcut", () => {
    expect(shortcutFromEvent(press("Space", { ctrlKey: true }))).toBe("Ctrl+Space");
    expect(shortcutFromEvent(press("KeyK", { ctrlKey: true, shiftKey: true }))).toBe("Ctrl+Shift+KeyK");
    expect(shortcutFromEvent(press("F8"))).toBe("F8");
  });

  it("waits while only modifiers are held", () => {
    expect(shortcutFromEvent(press("ControlLeft", { ctrlKey: true }))).toBeNull();
    expect(shortcutFromEvent(press("ShiftRight", { shiftKey: true }))).toBeNull();
  });

  it("shows readable keycaps", () => {
    expect(keycaps("Ctrl+Space", false)).toEqual(["Ctrl", "Space"]);
    expect(keycaps("Ctrl+Shift+KeyK", false)).toEqual(["Ctrl", "Shift", "K"]);
    expect(keycaps("Alt+Space", true)).toEqual(["Option", "Space"]);
    expect(keycaps("Super+Digit1", false)).toEqual(["Win", "1"]);
  });
});
