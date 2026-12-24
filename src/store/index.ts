import { create } from 'zustand';
import { emptyHistory, type History, record, redo, undo } from '../engine/history';
import { interpret, type Speech } from '../engine/interpreter';
import type { Point, Positions } from '../engine/layout';
import { createLineSplitter } from '../engine/lines';
import { createQueue } from '../engine/queue';
import { type Change, EMPTY_SCHEMA, findTable, sameSchema, type Schema } from '../engine/types';
import { reducedMotion } from './motion';

/** Lo que guarda cada paso de deshacer. */
interface Snapshot {
  readonly schema: Schema;
  readonly pins: Positions;
}

export interface Message extends Speech {
  readonly id: number;
}

export interface AppState extends Snapshot {
  readonly history: History<Snapshot>;
  /** Cambios del último turno: `tabla` o `tabla.columna`. */
  readonly highlights: ReadonlySet<string>;
  readonly messages: readonly Message[];
  readonly busy: boolean;
  /** El encuadre sigue al dibujo hasta que la persona mueve el lienzo. */
  readonly autoFrame: boolean;
  /** Tabla que se está dibujando, para seguirla si el diagrama no cabe. */
  readonly focus: string | null;

  playTurn(text: string): Promise<void>;
  undo(): void;
  redo(): void;
  clear(): void;
  rename(table: string, column: string | null, to: string): void;
  pin(table: string, point: Point): void;
  tidy(): void;
  setAutoFrame(on: boolean): void;
}

const NO_HIGHLIGHTS: ReadonlySet<string> = new Set();

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, reducedMotion() ? 0 : ms));

let nextMessage = 1;

export const useApp = create<AppState>()((set, get) => {
  const snapshot = (): Snapshot => ({ schema: get().schema, pins: get().pins });

  const travel = (move: typeof undo) => {
    const { busy, history, schema, pins } = get();
    if (busy) return;
    const step = move(history, { schema, pins });
    if (!step) return;
    set({
      history: step.history,
      schema: step.state.schema,
      pins: restorePins(step.state, schema, pins),
      highlights: NO_HIGHLIGHTS,
      focus: null,
    });
  };

  return {
    schema: EMPTY_SCHEMA,
    pins: {},
    history: emptyHistory(),
    highlights: NO_HIGHLIGHTS,
    messages: [],
    busy: false,
    autoFrame: true,
    focus: null,

    async playTurn(text) {
      if (get().busy) return;
      const before = snapshot();
      set({ busy: true, highlights: NO_HIGHLIGHTS });

      const queue = createQueue({
        getSchema: () => get().schema,
        onStep: ({ schema, changes }) =>
          set((s) => ({
            schema,
            pins: movePins(s.pins, changes),
            highlights: highlight(s.highlights, changes),
            focus: focusOf(changes) ?? s.focus,
          })),
        onSpeech: (speech) => set((s) => ({ messages: [...s.messages, { ...speech, id: nextMessage++ }] })),
        sleep,
      });
      const lines = createLineSplitter();
      queue.push(...lines.push(text), ...lines.end());
      queue.close();

      try {
        await queue.done;
      } finally {
        // Todo el turno es un solo paso de deshacer.
        set((s) => ({
          busy: false,
          focus: null,
          history: sameSchema(before.schema, s.schema) ? s.history : record(s.history, before),
        }));
      }
    },

    undo: () => travel(undo),
    redo: () => travel(redo),

    clear() {
      const { busy, schema, history } = get();
      if (busy || schema.tables.length === 0) return;
      set({
        history: record(history, snapshot()),
        schema: EMPTY_SCHEMA,
        pins: {},
        highlights: NO_HIGHLIGHTS,
        autoFrame: true,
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
