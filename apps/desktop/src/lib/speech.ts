// Reading answers aloud with the voices built into the operating system, so it works offline
// and nothing leaves the machine.

/** The best installed voice for a language: on this machine first, then a matching language. */
export function pickVoice(voices: SpeechSynthesisVoice[], language: string | null): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const want = (language || navigator.language || "en").toLowerCase().split("-")[0];
  const local = voices.filter((v) => v.localService);
  const pool = local.length ? local : voices;
  const sameLang = pool.filter((v) => v.lang.toLowerCase().startsWith(want));
  return sameLang.find((v) => v.default) ?? sameLang[0] ?? pool.find((v) => v.default) ?? pool[0];
}

export function speak(text: string, language: string | null, onEnd?: () => void): void {
  const synth = window.speechSynthesis;
  if (!synth || !text.trim()) return;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = pickVoice(synth.getVoices(), language);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  }
  utterance.rate = 1.0;
  if (onEnd) utterance.onend = onEnd;
  synth.speak(utterance);
}

export function stopSpeaking(): void {
  window.speechSynthesis?.cancel();
}

// Voices load asynchronously in some browsers; asking once early warms the list.
if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.getVoices();

export function pauseSpeaking(): void {
  window.speechSynthesis?.pause();
}

export function resumeSpeaking(): void {
  window.speechSynthesis?.resume();
}
