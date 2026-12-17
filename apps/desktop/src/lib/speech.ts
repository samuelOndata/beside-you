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

/** Sentences said one after the other, so the voice breathes between them like a person. */
export function sentences(text: string): string[] {
  return (text.match(/[^.!?…]+(?:[.!?…]+["')\]]*|$)/g) ?? []).map((t) => t.trim()).filter(Boolean);
}

// Halo's natural voice comes from the backend (Kokoro, on this computer), one sentence at a
// time. A sentence it cannot say in time is read by the system voice instead.
type Fetch = (text: string, language: string | null) => Promise<string | null>;
let fetchVoice: Fetch | null = null;
const said = new Map<string, Promise<string | null>>();
let token = 0;
let audio: HTMLAudioElement | null = null;
let paused = false;
let wake: (() => void) | null = null;
/** How long to wait for the natural voice before the system voice takes over. */
export const VOICE_WAIT_MS = 9000;

export function setNaturalVoice(fetch: Fetch | null): void {
  fetchVoice = fetch;
  said.clear();
}

function natural(text: string, language: string | null): Promise<string | null> {
  if (!fetchVoice) return Promise.resolve(null);
  const key = `${language ?? ""}|${text}`;
  let p = said.get(key);
  if (!p) {
    p = fetchVoice(text, language).catch(() => null);
    if (said.size > 80) said.clear();
    said.set(key, p);
  }
  return p;
}

/** Ask for every sentence of an answer at once, so each is ready when its turn comes. */
export function prepareSpeech(texts: string[], language: string | null): void {
  texts.flatMap(sentences).forEach((t) => void natural(t, language));
}

const within = <T,>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p, new Promise<T>((r) => window.setTimeout(() => r(fallback), ms))]);

function systemSay(text: string, language: string | null): Promise<void> {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve();
  return new Promise((done) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(synth.getVoices(), language);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    // A touch slower than reading speed; questions lift a little at the end, as when teaching.
    utterance.rate = 0.94;
    utterance.pitch = text.endsWith("?") ? 1.1 : 1.0;
    utterance.onend = () => done();
    utterance.onerror = () => done();
    synth.speak(utterance);
  });
}

function play(wav: string): Promise<void> {
  return new Promise((done) => {
    const a = new Audio(`data:audio/wav;base64,${wav}`);
    audio = a;
    a.onended = () => done();
    a.onerror = () => done();
    void a.play().catch(() => done());
  });
}

export function speak(text: string, language: string | null, onEnd?: () => void): void {
  stopSpeaking();
  const mine = ++token;
  const parts = sentences(text);
  if (!parts.length) return;
  void (async () => {
    for (const part of parts) {
      const wav = await within(natural(part, language), VOICE_WAIT_MS, null);
      while (paused && mine === token) await new Promise<void>((r) => (wake = r));
      if (mine !== token) return;
      if (wav) await play(wav);
      else await systemSay(part, language);
      if (mine !== token) return;
      await new Promise((r) => window.setTimeout(r, 180)); // a breath between sentences
    }
    if (mine === token) onEnd?.();
  })();
}

export function stopSpeaking(): void {
  token++;
  paused = false;
  wake?.();
  audio?.pause();
  audio = null;
  window.speechSynthesis?.cancel();
}

// Voices load asynchronously in some browsers; asking once early warms the list.
if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.getVoices();

export function pauseSpeaking(): void {
  paused = true;
  audio?.pause();
  window.speechSynthesis?.pause();
}

export function resumeSpeaking(): void {
  paused = false;
  wake?.();
  wake = null;
  void audio?.play().catch(() => {});
  window.speechSynthesis?.resume();
}
