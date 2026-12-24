import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLANK_MS, createVoice, PAUSE_MS, SILENCE_MS, TAIL_MS, type VoiceDeps, type VoiceState } from '../../src/voice/controller';
import type { DictationHandlers } from '../../src/voice/types';
import { dictationLanguage } from '../../src/voice/webInput';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(options: Partial<VoiceDeps> = {}) {
  const mics: (DictationHandlers & { stop: ReturnType<typeof vi.fn>; abort: ReturnType<typeof vi.fn> })[] = [];
  let changed: (speaking: boolean) => void = () => undefined;
  const app = { draft: '', busy: false, state: null as VoiceState | null, sent: [] as string[], spoken: [] as string[] };
  const output = {
    speak: (text: string) => (app.spoken.push(text), changed(true)),
    cancel: vi.fn(() => changed(false)),
    onChange: (listener: typeof changed) => (changed = listener),
  };
  const meter = { start: vi.fn(), stop: vi.fn(), level: () => null };
  const voice = createVoice({
    input: {
      start(handlers) {
        const mic = { ...handlers, stop: vi.fn(), abort: vi.fn() };
        mics.push(mic);
        return mic;
      },
    },
    output,
    meter,
    onState: (state) => (app.state = state),
    getDraft: () => app.draft,
    setDraft: (text) => (app.draft = text),
    send: (text) => app.sent.push(text),
    isBusy: () => app.busy,
    mayListenAgain: () => true,
    ...options,
  });
  const mic = () => mics.at(-1) as (typeof mics)[number];
  return { voice, app, mics, mic, output, meter, endSpeech: () => changed(false) };
}

it('pide siempre un español con país, porque Edge rechaza `es` y `es-419`', () => {
  expect(dictationLanguage(['es-419', 'es', 'es-ES', 'en'])).toBe('es-MX');
  expect(dictationLanguage(['es', 'es-PE'])).toBe('es-PE');
  expect(dictationLanguage(['es'])).toBe('es-ES');
  expect(dictationLanguage(['en-US'])).toBe('es-ES');
});

describe('dictado', () => {
  it('muestra lo parcial y envía solo tras una pausa sin texto nuevo', () => {
    const { voice, app, mic, meter } = setup();
    app.draft = 'Hola,';
    voice.toggle();
    expect(app.state?.dictation).toBe('opening');
    mic().onOpen();
    expect(app.state?.dictation).toBe('on');
    expect(meter.start).toHaveBeenCalled();
    mic().onText('una tienda');
    expect(app.draft).toBe('Hola, una tienda');
    vi.advanceTimersByTime(PAUSE_MS - 100);
    mic().onText('una tienda online');
    vi.advanceTimersByTime(PAUSE_MS - 100);
    // Repetir el mismo texto no cuenta como hablar.
    mic().onText('una tienda online');
    expect(mic().stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(mic().stop).toHaveBeenCalledOnce();
    mic().onText('una tienda en línea');
    mic().onEnd(null);
    expect(app.sent).toEqual(['Hola, una tienda en línea']);
    expect(app.state?.dictation).toBe('off');
    expect(meter.stop).toHaveBeenCalled();
    vi.advanceTimersByTime(SILENCE_MS);
    expect(app.sent).toHaveLength(1);
  });

  it('envía aunque el navegador nunca avise del final', () => {
    const { voice, app, mic } = setup();
    voice.toggle();
    mic().onOpen();
    mic().onText('hola');
    voice.toggle();
    vi.advanceTimersByTime(1000);
    expect(app.sent).toEqual(['hola']);
    mic().onText('tarde');
    mic().onEnd(null);
    expect(app.sent).toEqual(['hola']);
    expect(app.draft).toBe('hola');
  });

  it('sigue escuchando si el navegador se cansa del silencio, pero no para siempre', () => {
    const { voice, app, mics, mic } = setup();
    voice.toggle();
    mic().onOpen();
    mic().onEnd(null);
    vi.advanceTimersByTime(300);
    expect(mics).toHaveLength(2);
    vi.advanceTimersByTime(SILENCE_MS);
    expect(app.state).toMatchObject({ dictation: 'off', notice: 'silence' });
    expect(mic().abort).toHaveBeenCalled();
    expect(app.sent).toEqual([]);
  });

  it('explica los errores, y cancelar conserva lo dictado sin enviarlo', () => {
    const { voice, app, mics, mic } = setup();
    voice.toggle();
    mic().onEnd('not-allowed');
    expect(app.state).toMatchObject({ dictation: 'off', notice: 'not-allowed' });
    vi.advanceTimersByTime(SILENCE_MS);
    expect(mics).toHaveLength(1);
    voice.toggle();
    expect(app.state?.notice).toBeNull();
    mic().onOpen();
    mic().onText('hola');
    voice.cancel();
    vi.advanceTimersByTime(SILENCE_MS);
    expect(app).toMatchObject({ sent: [], draft: 'hola' });
  });

  it('avisa si el navegador oye pero responde vacío, y no molesta si después llega texto', () => {
    const { voice, app, mic } = setup();
    voice.toggle();
    mic().onOpen();
    mic().onText('');
    vi.advanceTimersByTime(BLANK_MS);
    expect(app.state).toMatchObject({ dictation: 'off', notice: 'no-text' });
    voice.toggle();
    mic().onOpen();
    mic().onText('');
    mic().onText('hola');
    vi.advanceTimersByTime(BLANK_MS);
    mic().onEnd(null);
    expect(app).toMatchObject({ sent: ['hola'], state: { notice: null } });
  });

  it('no abre el micrófono durante un turno', () => {
    const { voice, app, mics } = setup();
    app.busy = true;
    voice.toggle();
    expect(mics).toHaveLength(0);
  });
});

describe('la app no se escucha a sí misma', () => {
  it('abrir el micrófono calla la voz y espera a que se apague', () => {
    const { voice, app, mics, output } = setup();
    voice.speak('Listo, ya está');
    voice.toggle();
    expect(output.cancel).toHaveBeenCalled();
    expect(app.state).toMatchObject({ speaking: false, dictation: 'opening' });
    vi.advanceTimersByTime(TAIL_MS - 1);
    expect(mics).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(mics).toHaveLength(1);
  });

  it('con el micrófono abierto no habla', () => {
    const { voice, app } = setup();
    voice.toggle();
    voice.speak('hola');
    expect(app.spoken).toEqual([]);
  });

  it('empezar un turno cierra el micrófono', () => {
    const { voice, app, mic } = setup();
    voice.toggle();
    voice.turnStarted();
    expect(mic().abort).toHaveBeenCalled();
    expect(app.state?.dictation).toBe('off');
  });
});

describe('manos libres', () => {
  it('vuelve a escuchar cuando terminan el turno y la voz, en cualquier orden', () => {
    const { voice, mics, endSpeech } = setup();
    voice.turnStarted();
    voice.speak('a');
    voice.turnEnded(true);
    vi.advanceTimersByTime(5000);
    expect(mics).toHaveLength(0);
    endSpeech();
    vi.advanceTimersByTime(TAIL_MS);
    expect(mics).toHaveLength(1);
    voice.cancel();

    voice.turnStarted();
    voice.speak('b');
    endSpeech();
    vi.advanceTimersByTime(5000);
    expect(mics).toHaveLength(1);
    voice.turnEnded(true);
    vi.advanceTimersByTime(TAIL_MS);
    expect(mics).toHaveLength(2);
  });

  it('no se reabre apagado, tras un error ni si la persona lo cancela', () => {
    const off = setup({ mayListenAgain: () => false });
    off.voice.turnEnded(true);
    const failed = setup();
    failed.voice.turnEnded(false);
    const cancelled = setup();
    cancelled.voice.turnEnded(true);
    cancelled.voice.cancel();
    vi.advanceTimersByTime(5000);
    expect([off, failed, cancelled].map((s) => s.mics.length)).toEqual([0, 0, 0]);
  });
});
