import type { DictationError, DictationSession, SpeechInput, SpeechOutput, VolumeMeter } from './types';

/** Sin palabras nuevas durante este tiempo, el mensaje se envía. */
export const PAUSE_MS = 1700;
/** Si nadie habla, el micrófono se cierra solo. */
export const SILENCE_MS = 30_000;
/** Espera tras callar la voz de la app, para que el micrófono no recoja el final. */
export const TAIL_MS = 400;
/** Si el navegador oye pero no devuelve texto en este tiempo, se avisa. */
export const BLANK_MS = 6000;
const RESTART_MS = 250;
/** Tope para recibir el texto definitivo al terminar. */
const FINAL_MS = 1000;

export interface VoiceState {
  readonly dictation: 'off' | 'opening' | 'on' | 'closing';
  readonly speaking: boolean;
  readonly notice: DictationError | 'silence' | 'no-text' | null;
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
  /** Manos libres encendido y la app en condiciones de escuchar. */
  mayListenAgain(): boolean;
}

export type VoiceController = ReturnType<typeof createVoice>;

/**
 * Coordina micrófono y voz para que nunca estén abiertos a la vez:
 * al escuchar no se habla, y al hablar no se escucha.
 */
export function createVoice(deps: VoiceDeps) {
  const { input, output, meter } = deps;
  let state: VoiceState = { dictation: 'off', speaking: false, notice: null };
  let session: DictationSession | null = null;
  /** Cambia con cada sesión: lo que llegue tarde de una anterior se ignora. */
  let current = 0;
  let base = '';
  let heard = '';
  let pulseAt = -Infinity;
  /** Manos libres espera a que termine la voz para volver a escuchar. */
  let armed = false;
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

  const close = (notice: VoiceState['notice'] = null) => {
    current++;
    session?.abort();
    session = null;
    meter?.stop();
    for (const name of [...timers.keys()]) clear(name);
    set({ dictation: 'off', notice });
  };

  const complete = () => {
    const text = heard;
    close();
    if (text) deps.send(deps.getDraft());
  };

  const begin = () => {
    if (!input) return;
    const mine = ++current;
    const alive = () => mine === current;
    let text = '';
    session = input.start({
      onOpen() {
        if (!alive() || state.dictation !== 'opening') return;
        set({ dictation: 'on' });
        meter?.start();
      },
      onText(next) {
        if (!alive()) return;
        // Oyó algo, pero el servicio respondió vacío.
        if (!next && !heard && !timers.has('blank')) after('blank', BLANK_MS, () => close('no-text'));
        if (!next || next === text) return;
        text = heard = next;
        clear('blank');
        pulseAt = performance.now();
        deps.setDraft([base, heard].filter(Boolean).join(' '));
        clear('silence');
        if (state.dictation !== 'closing') after('pause', PAUSE_MS, finish);
      },
      onEnd(error) {
        if (!alive()) return;
        session = null;
        if (error) {
          armed = false;
          close(error);
        } else if (heard || state.dictation === 'closing') complete();
        // El navegador cierra el dictado tras unos segundos callados: se reabre hasta agotar la espera.
        else after('restart', RESTART_MS, begin);
      },
    });
  };

  /** Termina de escuchar y envía lo reconocido. */
  const finish = () => {
    if (state.dictation === 'off' || state.dictation === 'closing') return;
    if (!heard) return close();
    clear('pause');
    clear('silence');
    set({ dictation: 'closing' });
    after('final', FINAL_MS, complete);
    session?.stop();
  };

  const listen = () => {
    if (!input || state.dictation !== 'off' || deps.isBusy()) return;
    armed = false;
    clear('again');
    const wasSpeaking = state.speaking;
    output?.cancel();
    base = deps.getDraft().trim();
    heard = '';
    set({ dictation: 'opening', notice: null });
    after('silence', SILENCE_MS, () => close('silence'));
    if (wasSpeaking) after('restart', TAIL_MS, begin);
    else begin();
  };

  const listenAgain = () => {
    if (!armed || state.speaking || state.dictation !== 'off' || deps.isBusy()) return;
    after('again', TAIL_MS, () => {
      if (armed && !state.speaking && deps.mayListenAgain()) listen();
    });
  };

  output?.onChange((speaking) => {
    set({ speaking });
    if (!speaking) listenAgain();
  });

  return {
    /** Abre el micrófono o, si ya escucha, termina y envía. */
    toggle: () => (state.dictation === 'off' ? listen() : finish()),
    finish,
    /** Cierra el micrófono sin enviar. Lo dictado se queda en la caja. */
    cancel() {
      armed = false;
      clear('again');
      if (state.dictation !== 'off') close();
    },
    speak(text: string) {
      if (state.dictation === 'off') output?.speak(text);
    },
    silence: () => output?.cancel(),
    turnStarted() {
      armed = false;
      clear('again');
      output?.cancel();
      if (state.dictation !== 'off') close();
      else if (state.notice) set({ notice: null });
    },
    turnEnded(ok: boolean) {
      armed = ok;
      listenAgain();
    },
    /** Volumen de 0 a 1 para la nube. Sin medidor, un pulso con cada palabra reconocida. */
    level(): number {
      if (state.dictation !== 'on') return 0;
      return meter?.level() ?? 0.6 * Math.exp((pulseAt - performance.now()) / 200);
    },
  };
}
