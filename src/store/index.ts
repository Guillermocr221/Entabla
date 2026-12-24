import { create } from 'zustand';
import { annotate, buildRequest, type Turn, type TurnNote } from '../ai/conversation';
import { ModelError, type ModelErrorCode, type ModelProvider, type Usage } from '../ai/provider';
import { recordedProvider } from '../ai/recorded';
import { emptyHistory, type History, record, redo, undo } from '../engine/history';
import { interpret, type Speech } from '../engine/interpreter';
import type { Point, Positions } from '../engine/layout';
import { createLineSplitter } from '../engine/lines';
import { createQueue } from '../engine/queue';
import { type Change, EMPTY_SCHEMA, findTable, sameSchema, type Schema } from '../engine/types';
import { currentLanguage } from '../i18n';
import { DEMO } from '../recordings/demo';
import { containsKey } from './key';
import { reducedMotion } from './motion';
import { MAX_NAME, MAX_VERSIONS, type Project, type Version } from './project';

/** Lo que guarda cada paso de deshacer. */
interface Snapshot {
  readonly schema: Schema;
  readonly pins: Positions;
}

export type Message = { readonly id: number } & (
  | { readonly kind: 'user' | 'say' | 'ask'; readonly text: string }
  | { readonly kind: 'error'; readonly code: ModelErrorCode | 'key-in-message' }
  | { readonly kind: 'stopped' }
);

/** En qué va el turno. */
export type Phase = 'idle' | 'think' | 'draw';

export interface AppState extends Snapshot {
  /** Nombre que puso la persona, o vacío. */
  readonly name: string;
  /** El esquema tras cada turno que lo cambió, del más antiguo al más nuevo. */
  readonly versions: readonly Version[];
  readonly history: History<Snapshot>;
  /** Cambios del último turno: `tabla` o `tabla.columna`. */
  readonly highlights: ReadonlySet<string>;
  readonly messages: readonly Message[];
  /** Turnos que se envían a Claude como historial. */
  readonly turns: readonly Turn[];
  readonly draft: string;
  /** Tokens gastados desde que se abrió la página. */
  readonly usage: Usage;
  readonly busy: boolean;
  readonly phase: Phase;
  /** Cambios del último comando, para que la nube vuele hacia ellos. */
  readonly lastChanges: readonly Change[];
  /** Última frase de Claude, para leerla en voz alta. */
  readonly lastSpeech: Speech | null;
  /** Turnos vistos de la demostración, o `null` si no se está mostrando. */
  readonly demo: number | null;
  /** El encuadre sigue al dibujo hasta que la persona mueve el lienzo. */
  readonly autoFrame: boolean;
  /** Tabla que se está dibujando, para seguirla si el diagrama no cabe. */
  readonly focus: string | null;

  send(text: string, provider: ModelProvider): Promise<void>;
  /** Corta la llamada y el dibujo. Lo que ya se dibujó se queda. */
  stop(): void;
  setDraft(draft: string): void;
  /** Reproduce una respuesta grabada sin conversación. Solo para desarrollo. */
  playTurn(text: string): Promise<void>;
  /** Muestra el siguiente turno grabado; al terminar, vuelve a empezar. */
  playDemo(): Promise<void>;
  leaveDemo(): Promise<void>;
  /** Detiene lo que esté en marcha y espera a que termine del todo. */
  halt(): Promise<void>;
  /** Muestra otro proyecto en lugar del actual. */
  open(project: Project): void;
  setName(name: string): void;
  /** Vuelve al esquema de una versión. Se puede deshacer. */
  restore(version: Version): void;
  undo(): void;
  redo(): void;
  clear(): void;
  rename(table: string, column: string | null, to: string): void;
  pin(table: string, point: Point): void;
  tidy(): void;
  setAutoFrame(on: boolean): void;
}

const NO_HIGHLIGHTS: ReadonlySet<string> = new Set();

/** Pausa de la demostración antes de dibujar, para que se vea la nube pensando. */
const DEMO_THINK_MS = 1400;

const BLANK = {
  name: '',
  versions: [],
  schema: EMPTY_SCHEMA,
  pins: {},
  history: emptyHistory<Snapshot>(),
  highlights: NO_HIGHLIGHTS,
  messages: [],
  turns: [],
  lastChanges: [],
  lastSpeech: null,
  autoFrame: true,
  focus: null,
} satisfies Partial<AppState>;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, reducedMotion() ? 0 : ms));

let nextMessage = 1;

type NewMessage = Message extends infer M ? (M extends Message ? Omit<M, 'id'> : never) : never;
const withId = (message: NewMessage): Message => ({ ...message, id: nextMessage++ }) as Message;

export const useApp = create<AppState>()((set, get) => {
  const snapshot = (): Snapshot => ({ schema: get().schema, pins: get().pins });

  const say = (message: NewMessage) => set((s) => ({ messages: [...s.messages, withId(message)] }));

  /** El turno en marcha, para poder detenerlo y esperarlo. */
  let running: { abort: AbortController; done: Promise<unknown> } | null = null;

  const start = async (provider: ModelProvider, user: string | null) => {
    const abort = new AbortController();
    const done = turn(provider, user, abort.signal);
    running = { abort, done };
    try {
      return await done;
    } finally {
      running = null;
    }
  };

  /** Un turno completo, venga de Claude o de una grabación. Devuelve si llegó algo de texto. */
  const turn = async (provider: ModelProvider, user: string | null, signal: AbortSignal): Promise<boolean> => {
    const before = snapshot();
    const request = { ...buildRequest(get().turns, before.schema, user ?? '', currentLanguage()), signal };
    set({ busy: true, phase: 'think', highlights: NO_HIGHLIGHTS });
    if (user !== null) say({ kind: 'user', text: user });

    let understood = false;
    const queue = createQueue({
      getSchema: () => get().schema,
      onStep: ({ schema, changes }) => {
        if (changes.some((c) => c.kind === 'ignored')) return;
        understood = true;
        if (changes.length === 0) return;
        set((s) => ({
          schema,
          phase: 'draw',
          lastChanges: changes,
          pins: movePins(s.pins, changes),
          highlights: highlight(s.highlights, changes),
          focus: focusOf(changes) ?? s.focus,
        }));
      },
      onSpeech: (speech) => {
        understood = true;
        say(speech);
        set({ lastSpeech: speech });
      },
      sleep,
    });
    signal.addEventListener('abort', () => queue.cancel(), { once: true });

    const lines = createLineSplitter();
    let raw = '';
    let usage: Usage = { input: 0, output: 0 };
    let error: ModelErrorCode | null = null;
    try {
      for await (const chunk of provider.stream(request)) {
        if (signal.aborted) break;
        if (chunk.kind === 'usage') usage = chunk.usage;
        else {
          raw += chunk.text;
          queue.push(...lines.push(chunk.text));
        }
      }
    } catch (e) {
      error = e instanceof ModelError ? e.code : 'unknown';
    }
    const interrupted = signal.aborted || error !== null;
    // A medias, la última línea puede estar cortada: no se dibuja ni se recuerda.
    if (interrupted) {
      lines.discard();
      raw = raw.slice(0, raw.lastIndexOf('\n') + 1);
    } else queue.push(...lines.end());
    queue.close();
    await queue.done;

    const stopped = signal.aborted;
    if (!stopped && !error && !understood) error = 'unreadable';
    if (stopped) say({ kind: 'stopped' });
    else if (error) say({ kind: 'error', code: error });

    const answer = raw.trim();
    const cut = stopped || error !== null;
    set((s) => ({
      versions:
        user === null || s.demo !== null || sameSchema(before.schema, s.schema)
          ? s.versions
          : [...s.versions, { at: Date.now(), label: user, schema: s.schema, pins: s.pins }].slice(-MAX_VERSIONS),
      busy: false,
      phase: 'idle',
      focus: null,
      usage: { input: s.usage.input + usage.input, output: s.usage.output + usage.output },
      turns: user !== null && answer ? [...s.turns, { user, assistant: answer, ...(cut && { note: 'interrupted' as const }) }] : s.turns,
      // Todo el turno es un solo paso de deshacer.
      history: sameSchema(before.schema, s.schema) ? s.history : record(s.history, before),
    }));
    return answer !== '';
  };

  const travel = (move: typeof undo, note: TurnNote) => {
    const { busy, history, schema, pins, turns } = get();
    if (busy) return;
    const step = move(history, { schema, pins });
    if (!step) return;
    set({
      history: step.history,
      schema: step.state.schema,
      pins: restorePins(step.state, schema, pins),
      highlights: NO_HIGHLIGHTS,
      focus: null,
      // Claude recuerda sus respuestas: hay que decirle que el esquema ya no es el que dejó.
      turns: annotate(turns, note),
    });
  };

  return {
    ...BLANK,
    draft: '',
    usage: { input: 0, output: 0 },
    busy: false,
    phase: 'idle',
    demo: null,

    async send(text, provider) {
      const user = text.trim();
      if (!user) return;
      // Recién conectada la clave, la demostración puede estar todavía cerrándose.
      await get().leaveDemo();
      if (get().busy) return;
      set({ draft: '' });
      if (containsKey(user)) return say({ kind: 'error', code: 'key-in-message' });
      const answered = await start(provider, user);
      // Sin respuesta, el pedido vuelve a la caja para no tener que escribirlo otra vez.
      if (!answered && !get().draft) set({ draft: user });
    },

    stop: () => running?.abort.abort(),

    setDraft: (draft) => set({ draft }),

    async playTurn(text) {
      if (!get().busy) await start(recordedProvider(text), null);
    },

    async playDemo() {
      if (get().busy) return;
      const turns = DEMO[currentLanguage()];
      let { demo } = get();
      if (demo === null || demo >= turns.length) {
        demo = 0;
        set({ ...BLANK, demo });
      }
      const recorded = turns[demo];
      if (!recorded) return;
      set({ demo: demo + 1 });
      await start(recordedProvider(recorded.text, reducedMotion() ? 0 : DEMO_THINK_MS), recorded.user);
    },

    async leaveDemo() {
      if (get().demo === null) return;
      running?.abort.abort();
      await running?.done;
      if (get().demo !== null) set({ ...BLANK, demo: null });
    },

    async halt() {
      running?.abort.abort();
      await running?.done;
      // `send` todavía puede devolver el pedido a la caja.
      await new Promise((resolve) => setTimeout(resolve));
    },

    open: ({ messages, ...project }) => set({ ...BLANK, ...project, demo: null, messages: messages.map(withId) }),

    setName: (name) => set({ name: name.slice(0, MAX_NAME) }),

    restore(version) {
      const { busy, schema, history, turns } = get();
      if (busy || sameSchema(schema, version.schema)) return;
      set({
        history: record(history, snapshot()),
        schema: version.schema,
        pins: version.pins,
        highlights: NO_HIGHLIGHTS,
        autoFrame: true,
        turns: annotate(turns, 'restored'),
      });
    },

    undo: () => travel(undo, 'undo'),
    redo: () => travel(redo, 'redo'),

    clear() {
      const { busy, schema, history } = get();
      if (busy || schema.tables.length === 0) return;
      set({
        history: record(history, snapshot()),
        schema: EMPTY_SCHEMA,
        pins: {},
        highlights: NO_HIGHLIGHTS,
        autoFrame: true,
        // Es otro diseño: lo hablado antes ya no le sirve a Claude.
        turns: [],
      });
    },

    rename(table, column, to) {
      const { busy, schema, pins, history, highlights } = get();
      if (busy) return;
      const step = interpret(schema, `RENAME ${table}${column === null ? '' : `.${column}`} > ${to.trim().replace(/[\s.;]+/g, '_')}`);
      if (step.schema === schema) return;
      set({
        history: record(history, snapshot()),
        schema: step.schema,
        pins: movePins(pins, step.changes),
        highlights: highlight(highlights, step.changes),
      });
    },

    pin(table, point) {
      if (findTable(get().schema, table)) set((s) => ({ pins: { ...s.pins, [table]: point } }));
    },

    tidy() {
      // También se sueltan en el historial: deshacer no debe volver a fijar lo que se ordenó.
      const loose = (s: Snapshot): Snapshot => ({ ...s, pins: {} });
      set(({ history }) => ({
        pins: {},
        autoFrame: true,
        history: { past: history.past.map(loose), future: history.future.map(loose) },
      }));
    },

    setAutoFrame: (autoFrame) => {
      if (get().autoFrame !== autoFrame) set({ autoFrame });
    },
  };
});

/** Deshacer no cambia lo que se arrastró después; solo recupera el lugar de las tablas que vuelven. */
function restorePins(target: Snapshot, current: Schema, pins: Positions): Positions {
  const result: Record<string, Point> = {};
  for (const { name } of target.schema.tables) {
    const point = findTable(current, name) ? pins[name] : target.pins[name];
    if (point) result[name] = point;
  }
  return result;
}

function movePins(pins: Positions, changes: readonly Change[]): Positions {
  let result = pins;
  for (const c of changes) {
    if (c.kind === 'cleared') result = {};
    if (c.kind !== 'table-dropped' && c.kind !== 'table-renamed') continue;
    const name = c.kind === 'table-dropped' ? c.table : c.from;
    const point = result[name];
    if (!point) continue;
    result = Object.fromEntries(Object.entries(result).filter(([key]) => key !== name));
    if (c.kind === 'table-renamed') result = { ...result, [c.to]: point };
  }
  return result;
}

function highlight(current: ReadonlySet<string>, changes: readonly Change[]): ReadonlySet<string> {
  let keys = [...current];
  const move = (from: string, to: string) => {
    keys = keys.map((k) => (k === from ? to : k.startsWith(`${from}.`) ? to + k.slice(from.length) : k));
  };
  for (const c of changes) {
    switch (c.kind) {
      case 'cleared':
        keys = [];
        break;
      case 'table-added':
        keys.push(c.table);
        break;
      case 'table-renamed':
        move(c.from, c.to);
        keys.push(c.to);
        break;
      case 'column-renamed':
        move(`${c.table}.${c.from}`, `${c.table}.${c.to}`);
        keys.push(`${c.table}.${c.to}`);
        break;
      case 'column-dropped':
        // La columna ya no está: se resalta su tabla.
        keys.push(c.table);
        break;
      case 'table-dropped':
        keys = keys.filter((k) => k !== c.table && !k.startsWith(`${c.table}.`));
        break;
      case 'column-added':
      case 'column-changed':
      case 'ref-added':
      case 'ref-removed':
        keys.push(`${c.table}.${c.column}`);
    }
  }
  return new Set(keys);
}

function focusOf(changes: readonly Change[]): string | null {
  const c = changes.at(-1);
  if (!c || c.kind === 'ignored' || c.kind === 'cleared' || c.kind === 'table-dropped') return null;
  return c.kind === 'table-renamed' ? c.to : c.table;
}
