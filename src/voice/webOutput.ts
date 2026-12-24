import type { Lang } from '../i18n';
import type { SpeechOutput } from './types';

/** Cada cuánto se comprueba que el navegador sigue hablando. */
const CHECK_MS = 400;
/** Revisiones seguidas en silencio antes de darla por terminada. */
const QUIET_CHECKS = 4;

export interface WebSpeechOutput extends SpeechOutput {
  /** Falso si el equipo tiene voces, pero ninguna en el idioma actual. */
  hasVoice(): boolean;
  onVoices(listener: () => void): void;
}

/** `null` si el navegador no puede leer en voz alta. */
export function createWebSpeechOutput(language: () => Lang): WebSpeechOutput | null {
  if (!('speechSynthesis' in window)) return null;
  const synth = window.speechSynthesis;
  const speaks = (voice: SpeechSynthesisVoice) => voice.lang.toLowerCase().split(/[-_]/)[0] === language();
  // Al recargar, algunos navegadores siguen leyendo lo de la página anterior.
  synth.cancel();
  window.addEventListener('pagehide', () => synth.cancel());

  let listener: (speaking: boolean) => void = () => undefined;
  // Guardar las frases evita que el navegador las descarte antes de avisar que terminaron.
  let queue: SpeechSynthesisUtterance[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  let quiet = 0;

  const finishAll = () => {
    clearInterval(timer);
    timer = undefined;
    if (queue.length === 0) return;
    queue = [];
    listener(false);
  };
  const done = (utterance: SpeechSynthesisUtterance) => {
    if (!queue.includes(utterance)) return;
    if (queue.length === 1) finishAll();
    else queue = queue.filter((u) => u !== utterance);
  };
  /** Algunos navegadores olvidan avisar del final, o no llegan a empezar. */
  const check = () => {
    quiet = synth.speaking ? 0 : quiet + 1;
    if (quiet < QUIET_CHECKS) return;
    synth.cancel();
    finishAll();
  };
  const hasVoice = () => {
    const voices = synth.getVoices();
    return voices.length === 0 || voices.some(speaks);
  };

  return {
    hasVoice,
    onVoices: (callback) => synth.addEventListener?.('voiceschanged', callback),
    onChange: (next) => (listener = next),
    speak(text) {
      // Sin una acción previa de la persona, el navegador no permite hablar.
      if (!text || !hasVoice() || navigator.userActivation?.hasBeenActive === false) return;
      const utterance = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices().filter(speaks);
      // Las voces del equipo no envían el texto a ningún servicio.
      const voice = voices.find((v) => v.localService && v.default) ?? voices.find((v) => v.localService) ?? voices[0];
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang ?? language();
      utterance.onend = () => done(utterance);
      utterance.onerror = () => done(utterance);
      queue.push(utterance);
      quiet = 0;
      timer ??= setInterval(check, CHECK_MS);
      if (queue.length === 1) listener(true);
      synth.speak(utterance);
    },
    cancel() {
      synth.cancel();
      finishAll();
    },
  };
}
