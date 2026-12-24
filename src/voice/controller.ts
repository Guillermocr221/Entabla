import { type EchoMoment, findSpeech, letters } from './echo';
import type { DictationError, DictationSession, SpeechInput, SpeechOutput, VolumeMeter } from './types';

/** Sin palabras nuevas durante este tiempo, el mensaje se envía. */
export const PAUSE_MS = 1700;
/** Si nadie dice nada en este tiempo, el micrófono se cierra solo. */
export const IDLE_MS = 120_000;
/** Al abrir el micrófono con la app hablando, espera a que su voz se apague. */
export const TAIL_MS = 400;
/** Tras callarse la app, el dictado todavía puede entregar el final de su voz… */
export const ECHO_MS = 900;
/** …o la frase entera, si el servicio transcribe con retraso. */
export const LATE_ECHO_MS = 4000;
/** Si el navegador oye pero no devuelve texto en este tiempo, se avisa. */
export const BLANK_MS = 6000;
const RESTART_MS = 250;
/** Un fallo suelto en plena conversación no la termina. */
const RETRY_MS = 1000;
const MAX_FAILURES = 3;
/** Tope para recibir el texto definitivo al cerrar el micrófono. */
const FINAL_MS = 1000;

export interface VoiceState {
  /** El micrófono, que sigue abierto entre mensajes hasta que se cierra. */
  readonly dictation: 'off' | 'opening' | 'on' | 'closing';
  /** La persona ha dicho algo que todavía no se envía. */
  readonly hearing: boolean;
  readonly speaking: boolean;
  readonly notice: DictationError | 'idle' | 'hidden' | 'no-text' | null;
}

export interface VoiceDeps {
  readonly input: SpeechInput | null;
  readonly output: SpeechOutput | null;
  readonly meter: VolumeMeter | null;
  onState(state: VoiceState): void;
  getDraft(): string;
  setDraft(text: string): void;
  send(text: string): void;
  /** Hay un turno en marcha. */
  isBusy(): boolean;
}

export type VoiceController = ReturnType<typeof createVoice>;

/** Lo que se sabe de una frase del dictado. */
interface Phrase {
  readonly moment: EchoMoment | null;
  /** Palabras iniciales que eran eco, o `null` si aún no se distingue a la persona. */
  skip: number | null;
}

const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

/**
 * Lleva la conversación: el micrófono queda abierto, cada pausa envía un mensaje
 * y hablar interrumpe a la app. Lo que el micrófono oye de la propia app se descarta.
 */
export function createVoice(deps: VoiceDeps) {
  const { input, output, meter } = deps;
  let state: VoiceState = { dictation: 'off', hearing: false, speaking: false, notice: null };
  let session: DictationSession | null = null;
  /** Cambia con cada sesión: lo que llegue tarde de una anterior se ignora. */
  let current = 0;
  let failures = 0;
  /** El dictado ya funcionó en esta conversación. */
  let works = false;

  /** Frases de la sesión, tal como llegaron. */
  let parts: readonly string[] = [];
  let phrases: Phrase[] = [];
  /** Las primeras frases que ya se enviaron, y las palabras de la última por si sigue creciendo. */
  let taken = 0;
  let takenWords: readonly string[] = [];

  /** Mensaje en curso: lo que ya había en la caja, lo dicho en sesiones anteriores y todo lo oído. */
  let base = '';
  let carried = '';
  let heard = '';
  /** Ya hubo una pausa: se envía en cuanto se pueda. */
  let ready = false;

  /** Lo que dijo la app en este turno y en el anterior. */
  let spoken: string[] = [];
  let spokenBefore: string[] = [];
  let quietAt = -Infinity;
  let pulseAt = -Infinity;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const set = (change: Partial<VoiceState>) => {
    state = { ...state, ...change };
    deps.onState(state);
  };
  const clear = (name: string) => {
    clearTimeout(timers.get(name));
    timers.delete(name);
  };
  const after = (name: string, ms: number, run: () => void) => {
    clear(name);
    timers.set(name, setTimeout(run, ms));
  };

  const waitForSpeech = () =>
    after('idle', IDLE_MS, () => {
      if (deps.isBusy() || state.speaking) waitForSpeech();
      else close('idle');
    });

  /** Da por entregado todo lo oído: lo siguiente será otro mensaje. */
  const consume = () => {
    taken = parts.length;
    takenWords = wordsOf(parts.at(-1) ?? '');
    phrases = [];
    base = carried = heard = '';
    ready = false;
    clear('pause');
    if (state.hearing) set({ hearing: false });
  };

  const close = (notice: VoiceState['notice'] = null) => {
    current++;
    session?.abort();
    session = null;
    meter?.stop();
    for (const name of [...timers.keys()]) clear(name);
    consume();
    set({ dictation: 'off', notice });
  };

  const deliver = () => {
    if (!heard) return;
    ready = true;
    if (deps.isBusy()) return;
    consume();
    deps.send(deps.getDraft());
  };

  /** Lo que dijo la persona en una frase, sin lo ya enviado ni el eco de la app. */
  const speechIn = (index: number): string => {
    let words = wordsOf(parts[index] ?? '');
    if (index < taken) {
      const grew = words.length > takenWords.length && takenWords.every((word, i) => letters(word) === letters(words[i] ?? ''));
      words = grew ? words.slice(takenWords.length) : [];
    }
    if (words.length === 0) return '';
    const quiet = performance.now() - quietAt;
    const moment = state.speaking ? 'during' : quiet < ECHO_MS ? 'tail' : quiet < LATE_ECHO_MS ? 'late' : null;
    const phrase = (phrases[index] ??= { moment, skip: null });
    if (phrase.moment === null) return words.join(' ');
    phrase.skip ??= findSpeech(words, [...spokenBefore, ...spoken], phrase.moment);
    return phrase.skip === null ? '' : words.slice(phrase.skip).join(' ');
  };

  const onText = (next: readonly string[]) => {
    parts = next;
    // Oyó algo, pero el servicio responde siempre vacío.
    if (!works && !next.some(Boolean) && !timers.has('blank')) after('blank', BLANK_MS, () => close('no-text'));
    if (next.some(Boolean)) {
      works = true;
      failures = 0;
      clear('blank');
    }
    const said = [carried];
    for (let i = Math.max(0, taken - 1); i < next.length; i++) said.push(speechIn(i));
    const text = said.filter(Boolean).join(' ');
    if (!text || text === heard) return;
    // El servicio pule mayúsculas y signos al final: no es que la persona siga hablando.
    const polished = letters(text) === letters(heard);
    heard = text;
    if (polished) return deps.setDraft([base, heard].filter(Boolean).join(' '));
    ready = false;
    pulseAt = performance.now();
    if (!state.hearing) {
      base = deps.getDraft().trim();
      set({ hearing: true });
      // Hablar interrumpe a la app.
      output?.cancel();
    }
    deps.setDraft([base, heard].filter(Boolean).join(' '));
    waitForSpeech();
    if (state.dictation !== 'closing') after('pause', PAUSE_MS, deliver);
  };

  const begin = () => {
    if (!input) return;
    const mine = ++current;
    const alive = () => mine === current;
    // La sesión nueva numera sus frases desde cero.
    carried = heard;
    parts = [];
    phrases = [];
    taken = 0;
    takenWords = [];
    session = input.start({
      onOpen() {
        if (!alive() || state.dictation !== 'opening') return;
        set({ dictation: 'on' });
        meter?.start();
      },
      onText(next) {
        if (alive()) onText(next);
      },
      onEnd(error) {
        if (!alive()) return;
        session = null;
        if (state.dictation === 'closing') return complete();
        if (error) {
          const passing = works && (error === 'service' || error === 'unknown') && ++failures < MAX_FAILURES;
          if (!passing) return close(error);
        }
        // Los navegadores cierran el dictado cada cierto tiempo: se reabre y la conversación sigue.
        after('restart', error ? RETRY_MS : RESTART_MS, begin);
      },
    });
  };

  /** Cierra el micrófono y envía lo que estuviera a medias. */
  const complete = () => {
    const pending = heard !== '' && !deps.isBusy();
    close();
    if (pending) deps.send(deps.getDraft());
  };

  const open = () => {
    if (!input) return;
    const wasSpeaking = state.speaking;
    output?.cancel();
    works = false;
    failures = 0;
    set({ dictation: 'opening', notice: null });
    waitForSpeech();
    if (wasSpeaking) after('restart', TAIL_MS, begin);
    else begin();
  };

  output?.onChange((speaking) => {
    if (!speaking) quietAt = performance.now();
    set({ speaking });
  });

  return {
    /** Abre el micrófono o lo cierra enviando lo que estuviera a medias. */
    toggle() {
      if (state.dictation === 'off') return open();
      if (state.dictation === 'closing') return;
      if (!heard || !session) return complete();
      clear('pause');
      set({ dictation: 'closing' });
      after('final', FINAL_MS, complete);
      session.stop();
    },
    /** Cierra el micrófono sin enviar. Lo dictado se queda en la caja. */
    cancel(notice: 'hidden' | null = null) {
      if (state.dictation !== 'off') close(notice);
    },
    /** La persona corrige a mano: lo dictado pasa a ser texto suyo y no se envía solo. */
    typed: consume,
    speak(text: string) {
      if (state.hearing || state.dictation === 'opening') return;
      spoken.push(text);
      output?.speak(text);
    },
    silence: () => output?.cancel(),
    turnStarted() {
      consume();
      output?.cancel();
      spokenBefore = spoken;
      spoken = [];
      if (state.notice) set({ notice: null });
    },
    /** Envía lo que la persona dijo mientras Claude trabajaba. */
    turnEnded() {
      if (state.dictation !== 'off') waitForSpeech();
      if (ready) deliver();
    },
    /** Volumen de 0 a 1 para la nube. Sin medidor, un pulso con cada palabra reconocida. */
    level(): number {
      // Mientras habla la app, el micrófono la oye a ella.
      if (state.dictation !== 'on' || (state.speaking && !state.hearing)) return 0;
      return meter?.level() ?? 0.6 * Math.exp((pulseAt - performance.now()) / 200);
    },
  };
}
