import type { Turn } from '../ai/conversation';
import { interpret } from '../engine/interpreter';
import type { Point, Positions } from '../engine/layout';
import { toCommands } from '../engine/serialize';
import { EMPTY_SCHEMA, findTable, type Schema } from '../engine/types';
import { containsKey } from './key';

/** Lo que se conserva al recargar la página. */
export interface Project {
  readonly schema: Schema;
  readonly pins: Positions;
  readonly turns: readonly Turn[];
  readonly messages: readonly { readonly kind: 'user' | 'say' | 'ask'; readonly text: string }[];
  readonly draft: string;
}

const NAME = 'entabla:proyecto';
const MAX_MESSAGES = 60;

export function saveProject({ schema, pins, turns, messages, draft }: Project): void {
  try {
    localStorage.setItem(
      NAME,
      JSON.stringify({
        version: 1,
        // Como comandos: al cargar pasa por el intérprete, que descarta cualquier dato inválido.
        schema: toCommands(schema),
        pins,
        turns: turns.slice(-20),
        messages: messages.slice(-MAX_MESSAGES).map(({ kind, text }) => ({ kind, text })),
        // Si alguien pega su clave en el mensaje, no debe quedar guardada.
        draft: containsKey(draft) ? '' : draft,
      }),
    );
  } catch {
    console.warn('[entabla] el navegador no permitió guardar el proyecto');
  }
}

export function loadProject(): Project | null {
  try {
    return parseProject(localStorage.getItem(NAME));
  } catch {
    return null;
  }
}

/** Lee un proyecto guardado y descarta lo que no tenga la forma esperada. */
export function parseProject(json: string | null): Project | null {
  const data: unknown = json ? JSON.parse(json) : null;
  if (!isObject(data) || data.version !== 1 || typeof data.schema !== 'string') return null;

  const schema = data.schema.split('\n').reduce<Schema>((s, line) => interpret(s, line).schema, EMPTY_SCHEMA);
  const pins: Record<string, Point> = {};
  for (const [name, p] of Object.entries(isObject(data.pins) ? data.pins : {})) {
    if (findTable(schema, name) && isObject(p) && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      pins[name] = { x: p.x as number, y: p.y as number };
    }
  }
  return {
    schema,
    pins,
    turns: list(data.turns).flatMap((t): Turn[] => {
      if (typeof t.user !== 'string' || typeof t.assistant !== 'string' || !t.user || !t.assistant) return [];
      const { user, assistant, note } = t;
      return [note === 'undo' || note === 'redo' || note === 'interrupted' ? { user, assistant, note } : { user, assistant }];
    }),
    messages: list(data.messages).flatMap(({ kind, text }) =>
      (kind === 'user' || kind === 'say' || kind === 'ask') && typeof text === 'string' ? [{ kind, text }] : [],
    ),
    draft: typeof data.draft === 'string' ? data.draft : '',
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isObject) : []);
