import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BLANK_MS,
  createVoice,
  ECHO_MS,
  IDLE_MS,
  LATE_ECHO_MS,
  PAUSE_MS,
  TAIL_MS,
  type VoiceDeps,
  type VoiceState,
} from '../../src/voice/controller';
import { type EchoMoment, findSpeech } from '../../src/voice/echo';
import type { DictationHandlers } from '../../src/voice/types';
import { dictationLanguage } from '../../src/voice/webInput';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(options: Partial<VoiceDeps> = {}) {
  const mics: (DictationHandlers & { stop: ReturnType<typeof vi.fn>; abort: ReturnType<typeof vi.fn> })[] = [];
  let changed: (speaking: boolean) => void = () => undefined;
  const app = { draft: '', busy: false, state: null as VoiceState | null, sent: [] as string[], spoken: [] as string[] };
  const output = {
    speak: (text: string) => {
      app.spoken.push(text);
      changed(true);
    },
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
    send: (text) => {
      app.sent.push(text);
      app.draft = '';
    },
    isBusy: () => app.busy,
    ...options,
  });
  const mic = () => mics.at(-1) as (typeof mics)[number];
  return { voice, app, mics, mic, output, meter, endSpeech: () => changed(false) };
}

it('pide siempre un español con país, porque Edge rechaza `es` y `es-419`', () => {
  expect(dictationLanguage(['es-419', 'es', 'es-ES', 'en'], 'es')).toBe('es-MX');
  expect(dictationLanguage(['es', 'es-PE'], 'es')).toBe('es-PE');
  expect(dictationLanguage(['es'], 'es')).toBe('es-ES');
  expect(dictationLanguage(['en-US'], 'es')).toBe('es-ES');
  expect(dictationLanguage(['es-PE', 'en', 'en-GB'], 'en')).toBe('en-GB');
  expect(dictationLanguage(['es-PE', 'en'], 'en')).toBe('en-US');
});

/** Abre el micrófono y deja la conversación lista. */
function talking() {
  const s = setup();
  s.voice.toggle();
  s.mic().onOpen();
  const pause = () => vi.advanceTimersByTime(PAUSE_MS);
  return { ...s, pause };
}

describe('conversación con el micrófono abierto', () => {
  it('cada pausa envía un mensaje y el micrófono sigue abierto', () => {
    const { voice, app, mics, mic, pause, meter } = talking();
    app.draft = 'Hola,';
    mic().onText(['una tienda']);
    expect(app).toMatchObject({ draft: 'Hola, una tienda', state: { hearing: true } });
    vi.advanceTimersByTime(PAUSE_MS - 100);
    mic().onText(['una tienda online']);
    vi.advanceTimersByTime(PAUSE_MS - 100);
    // Pulir la frase no cuenta como seguir hablando.
    mic().onText(['Una tienda online.']);
    vi.advanceTimersByTime(100);
    expect(app.sent).toEqual(['Hola, Una tienda online.']);
    voice.turnStarted();
    voice.turnEnded();
    mic().onText(['Una tienda online.', 'con marcas']);
    pause();
    expect(app.sent.slice(1)).toEqual(['con marcas']);
    expect(app.state).toMatchObject({ dictation: 'on', hearing: false });
    expect(mics).toHaveLength(1);
    expect(meter.stop).not.toHaveBeenCalled();
  });

  it('si la frase enviada sigue creciendo, solo lo nuevo es otro mensaje', () => {
    const { app, mic, pause } = talking();
    mic().onText(['quiero una tienda']);
    pause();
    mic().onText(['Quiero una tienda.']);
    pause();
    mic().onText(['Quiero una tienda con pagos']);
    pause();
    expect(app.sent).toEqual(['quiero una tienda', 'con pagos']);
  });

  it('lo dicho mientras Claude trabaja se envía al terminar', () => {
    const { voice, app, mic, pause } = talking();
    app.busy = true;
    voice.turnStarted();
    mic().onText(['y también cupones']);
    pause();
    voice.speak('Listo, ya dibujé todo');
    expect(app).toMatchObject({ sent: [], spoken: [], state: { hearing: true } });
    app.busy = false;
    voice.turnEnded();
    expect(app.sent).toEqual(['y también cupones']);
  });

  it('no envía a mitad de frase aunque el turno termine', () => {
    const { voice, app, mic, pause } = talking();
    app.busy = true;
    mic().onText(['agrega']);
    app.busy = false;
    voice.turnEnded();
    expect(app.sent).toEqual([]);
    mic().onText(['agrega cupones']);
    pause();
    expect(app.sent).toEqual(['agrega cupones']);
  });

  it('si el navegador corta el dictado, lo reabre sin perder lo dicho', () => {
    const { app, mics, mic, pause } = talking();
    mic().onText(['quiero una']);
    mic().onEnd(null);
    vi.advanceTimersByTime(300);
    expect(mics).toHaveLength(2);
    mic().onText(['tienda']);
    expect(app.draft).toBe('quiero una tienda');
    pause();
    expect(app.sent).toEqual(['quiero una tienda']);
  });

  it('aguanta un fallo suelto del servicio, pero no tres seguidos', () => {
    const { app, mic } = talking();
    mic().onText(['hola']);
    for (let i = 0; i < 2; i++) {
      mic().onEnd('service');
      vi.advanceTimersByTime(1000);
      expect(app.state?.dictation).toBe('on');
    }
    mic().onEnd('service');
    expect(app.state).toMatchObject({ dictation: 'off', notice: 'service' });
  });

  it('pulsar el micrófono lo cierra y envía lo que estuviera a medias', () => {
    const { voice, app, mic, meter } = talking();
    mic().onText(['hola']);
    voice.toggle();
    expect(mic().stop).toHaveBeenCalled();
    mic().onText(['hola Claude']);
    mic().onEnd(null);
    expect(app).toMatchObject({ sent: ['hola Claude'], state: { dictation: 'off' } });
    expect(meter.stop).toHaveBeenCalled();
    voice.toggle();
    mic().onOpen();
    voice.toggle();
    expect(app).toMatchObject({ sent: ['hola Claude'], state: { dictation: 'off' } });
  });

  it('escribir a mano evita el envío automático', () => {
    const { voice, app, mic, pause } = talking();
    mic().onText(['una tienda']);
    voice.typed();
    app.draft = 'una tiendas';
    pause();
    expect(app.sent).toEqual([]);
    mic().onText(['una tienda', 'con pagos']);
    expect(app.draft).toBe('una tiendas con pagos');
  });

  it('explica por qué se cerró: permiso, silencio largo o respuestas vacías', () => {
    const denied = setup();
    denied.voice.toggle();
    denied.mic().onEnd('not-allowed');
    const idle = talking();
    vi.advanceTimersByTime(IDLE_MS);
    const blank = talking();
    blank.mic().onText(['']);
    vi.advanceTimersByTime(BLANK_MS);
    expect([denied, idle, blank].map((s) => [s.app.state?.dictation, s.app.state?.notice])).toEqual([
      ['off', 'not-allowed'],
      ['off', 'idle'],
      ['off', 'no-text'],
    ]);
  });
});

describe('la app no se transcribe a sí misma', () => {
  it('descarta su propia voz y deja pasar a quien la interrumpe', () => {
    const { voice, app, output, mic, pause } = talking();
    voice.turnStarted();
    output.cancel.mockClear();
    voice.speak('Agrego la tabla producto con su precio.');
    mic().onText(['agrego la']);
    mic().onText(['agregó la tabla productos con su']);
    pause();
    expect(app).toMatchObject({ sent: [], draft: '', state: { hearing: false, speaking: true } });
    expect(output.cancel).not.toHaveBeenCalled();
    mic().onText(['agregó la tabla productos con su espera mejor clientes']);
    expect(output.cancel).toHaveBeenCalled();
    expect(app).toMatchObject({ draft: 'espera mejor clientes', state: { hearing: true, speaking: false } });
    pause();
    expect(app.sent).toEqual(['espera mejor clientes']);
  });

  it('una transcripción que llega tarde también se descarta, pero contestar con sus palabras no', () => {
    const { voice, app, mic, pause, endSpeech } = talking();
    voice.speak('¿Quieres que agregue la tabla de pagos?');
    endSpeech();
    vi.advanceTimersByTime(ECHO_MS + 300);
    mic().onText(['quieres que agregue la tabla de pagos']);
    pause();
    expect(app.sent).toEqual([]);
    mic().onText(['quieres que agregue la tabla de pagos', 'agrega la tabla']);
    pause();
    expect(app.sent).toEqual(['agrega la tabla']);
  });

  it('pasado el tiempo del eco no filtra nada', () => {
    const { voice, app, mic, pause, endSpeech } = talking();
    voice.speak('Agrego clientes.');
    endSpeech();
    vi.advanceTimersByTime(LATE_ECHO_MS);
    mic().onText(['agrego clientes']);
    pause();
    expect(app.sent).toEqual(['agrego clientes']);
  });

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
});

describe('separar el eco de la persona', () => {
  const app = ['Agrego producto y categoría para la tienda.', '¿Un cliente puede tener varias direcciones de envío?'];
  const user = (heard: string, moment: EchoMoment = 'during') => {
    const words = heard.split(' ');
    const from = findSpeech(words, app, moment);
    return from === null ? null : words.slice(from).join(' ');
  };

  it.each([
    'agrego',
    'a negro',
    'a negro producto',
    'agrego producto y categorías para la tienda',
    'agregó productos y categoría para tienda un cliente',
    'un cliente puede tener varias direcciones de envió',
    'cliente puede tener varias direcciones',
    'varias direcciones del envío',
  ])('eco: «%s»', (heard) => expect(user(heard)).toBeNull());

  it.each([
    ['no', 'no'],
    ['sí', 'sí'],
    ['espera', 'espera'],
    ['mejor quita eso', 'mejor quita eso'],
    ['agrega marcas y logos', 'agrega marcas y logos'],
    ['el cliente no tiene direcciones', 'el cliente no tiene direcciones'],
    ['agrego producto y categoría no espera falta marca', 'no espera falta marca'],
    ['quiero que borres todo lo que hiciste', 'quiero que borres todo lo que hiciste'],
  ])('persona mientras la app habla: «%s»', (heard, expected) => expect(user(heard)).toBe(expected));

  it('justo después de callarse basta una palabra', () => {
    expect(user('muchas', 'tail')).toBe('muchas');
    expect(user('sí claro', 'tail')).toBe('sí claro');
    expect(user('envío', 'tail')).toBeNull();
    expect(user('varias direcciones', 'late')).toBe('varias direcciones');
  });
});
