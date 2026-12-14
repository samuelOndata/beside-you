// The talk key: turning a key press into a shortcut string the Rust side understands, and a
// shortcut string into the keycaps the notch shows.

const MODIFIER_CODES = new Set([
  "ControlLeft", "ControlRight", "AltLeft", "AltRight", "ShiftLeft", "ShiftRight", "MetaLeft", "MetaRight",
]);

export const isMac = () => typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent);

type KeyLike = Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

/** "Ctrl+Shift+KeyK" style string for a key press, or null while only modifiers are down. */
export function shortcutFromEvent(e: KeyLike): string | null {
  if (!e.code || MODIFIER_CODES.has(e.code)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Super");
  parts.push(e.code);
  return parts.join("+");
}

/** Keycap labels for a shortcut string: "Ctrl+KeyK" → ["Ctrl", "K"]. */
export function keycaps(shortcut: string, mac = isMac()): string[] {
  return shortcut.split("+").map((part) => {
    const p = part.trim();
    if (/^Key[A-Z]$/.test(p)) return p.slice(3);
    if (/^Digit\d$/.test(p)) return p.slice(5);
    switch (p.toLowerCase()) {
      case "ctrl":
      case "control":
        return mac ? "Control" : "Ctrl";
      case "alt":
      case "option":
        return mac ? "Option" : "Alt";
      case "super":
      case "meta":
      case "cmd":
      case "command":
        return mac ? "Cmd" : "Win";
      default:
        return p;
    }
  });
}
