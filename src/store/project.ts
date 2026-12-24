import type { Turn } from '../ai/conversation';
import { interpret } from '../engine/interpreter';
import type { Point, Positions } from '../engine/layout';
import { toCommands } from '../engine/serialize';
import { EMPTY_SCHEMA, findTable, type Schema } from '../engine/types';
import { containsKey, withoutKeys } from './key';

/** El esquema tal como quedó tras un turno. */
export interface Version {
  readonly at: number;
  /** El pedido que lo produjo. */
  readonly label: string;
  readonly schema: Schema;
  readonly pins: Positions;
}

/** Un proyecto completo: lo que se guarda y lo que se exporta. */
export interface Project {
  /** Nombre que puso la persona, o vacío si no le ha puesto ninguno. */
  readonly name: string;
  readonly schema: Schema;
  readonly pins: Positions;
  readonly turns: readonly Turn[];
  readonly messages: readonly { readonly kind: 'user' | 'say' | 'ask'; readonly text: string }[];
  readonly versions: readonly Version[];
  readonly draft: string;
}

const FORMAT = 1;
const MAX_MESSAGES = 500;
const MAX_TURNS = 20;
export const MAX_VERSIONS = 100;
export const MAX_NAME = 80;
const MAX_TITLE = 48;

export const EMPTY_PROJECT: Project = { name: '', schema: EMPTY_SCHEMA, pins: {}, turns: [], messages: [], versions: [], draft: '' };

export const isEmpty = (p: Project): boolean =>
  !p.name && !p.draft && p.schema.tables.length === 0 && p.messages.length === 0 && p.versions.length === 0;

/** Sin nombre propio, el proyecto se llama como su primer pedido. Vacío si tampoco hay. */
export function titleOf({ name, messages }: Pick<Project, 'name'> & { readonly messages: readonly { kind: string; text?: string }[] }): string {
  const text = (name || messages.find((m) => m.kind === 'user')?.text || '').replace(/\s+/g, ' ').trim();
  if (name || text.length <= MAX_TITLE) return text;
  return `${text.slice(0, MAX_TITLE).replace(/\s+\S*$/, '')}…`;
}

export function serializeProject({ name, schema, pins, turns, messages, versions, draft }: Project): string {
  const json = JSON.stringify({
    app: 'entabla',
    version: FORMAT,
    name,
    // Como comandos: al cargar pasa por el intérprete, que descarta cualquier dato inválido.
    schema: toCommands(schema),
    pins,
    turns: turns.slice(-MAX_TURNS),
    messages: messages.slice(-MAX_MESSAGES).map(({ kind, text }) => ({ kind, text })),
    versions: versions.slice(-MAX_VERSIONS).map((v) => ({ at: v.at, label: v.label, schema: toCommands(v.schema), pins: v.pins })),
    // Si alguien pega su clave en el mensaje, no debe quedar guardada.
    draft: containsKey(draft) ? '' : draft,
  });
  return withoutKeys(json);
}

export type ProjectProblem = 'not-a-project' | 'newer';

/** Lee un proyecto guardado o un archivo, y descarta lo que no tenga la forma esperada. */
export function parseProject(json: string): Project | ProjectProblem {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return 'not-a-project';
  }
  if (!isObject(data) || typeof data.version !== 'number' || typeof data.schema !== 'string') return 'not-a-project';
  if (data.version > FORMAT) return 'newer';

  const schema = parseSchema(data.schema);
  return {
    name: typeof data.name === 'string' ? data.name.trim().slice(0, MAX_NAME) : '',
    schema,
    pins: parsePins(data.pins, schema),
    turns: list(data.turns).flatMap((t): Turn[] => {
      const { user, assistant, note } = t;
      if (typeof user !== 'string' || typeof assistant !== 'string' || !user || !assistant) return [];
      const known = note === 'undo' || note === 'redo' || note === 'interrupted' || note === 'restored';
      return [known ? { user, assistant, note } : { user, assistant }];
    }),
    messages: list(data.messages).flatMap(({ kind, text }) =>
      (kind === 'user' || kind === 'say' || kind === 'ask') && typeof text === 'string' ? [{ kind, text }] : [],
    ),
    versions: list(data.versions)
      .slice(-MAX_VERSIONS)
      .flatMap(({ at, label, schema: commands, pins }): Version[] => {
        // Una fecha imposible haría fallar la lista al mostrarla.
        if (typeof at !== 'number' || Number.isNaN(new Date(at).getTime()) || typeof label !== 'string' || typeof commands !== 'string') return [];
        const past = parseSchema(commands);
        return [{ at, label, schema: past, pins: parsePins(pins, past) }];
      }),
    draft: typeof data.draft === 'string' ? data.draft : '',
  };
}

const parseSchema = (commands: string) =>
  commands.split('\n').reduce<Schema>((s, line) => interpret(s, line).schema, EMPTY_SCHEMA);

function parsePins(value: unknown, schema: Schema): Positions {
  const pins: Record<string, Point> = {};
  for (const [name, p] of Object.entries(isObject(value) ? value : {})) {
    if (findTable(schema, name) && isObject(p) && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      pins[name] = { x: p.x as number, y: p.y as number };
    }
  }
  return pins;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isObject) : []);
