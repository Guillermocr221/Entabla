import { interpret } from '../src/engine/interpreter';
import { type Change, EMPTY_SCHEMA, type Schema } from '../src/engine/types';

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** Aplica varias líneas congelando cada estado: si el intérprete muta algo, la prueba falla. */
export function run(text: string, start: Schema = EMPTY_SCHEMA): { schema: Schema; changes: Change[] } {
  let schema = deepFreeze(start);
  const changes: Change[] = [];
  for (const line of text.split('\n')) {
    const step = interpret(schema, line);
    schema = deepFreeze(step.schema);
    changes.push(...step.changes);
  }
  return { schema, changes };
}

export const build = (text: string): Schema => run(text).schema;

/** Escribe el esquema en líneas cortas, para comparar de un vistazo. */
export const dump = (schema: Schema): string[] => [
  ...schema.tables.flatMap((t) => [
    t.name,
    ...t.columns.map((c) => `${t.name}.${c.name} ${c.type}${c.pk ? ' PK' : ''}${c.nn ? ' NN' : ''}${c.uq ? ' UQ' : ''}`),
  ]),
  ...schema.refs.map((r) => `${r.table}.${r.column} > ${r.refTable}.${r.refColumn}`),
];

export function assertConsistent(schema: Schema): void {
  const names = schema.tables.map((t) => t.name);
  if (new Set(names).size !== names.length) throw new Error('tablas repetidas');
  for (const t of schema.tables) {
    const columns = t.columns.map((c) => c.name);
    if (new Set(columns).size !== columns.length) throw new Error(`columnas repetidas en ${t.name}`);
  }
  const has = (table: string, column: string) =>
    schema.tables.some((t) => t.name === table && t.columns.some((c) => c.name === column));
  const outgoing = new Set<string>();
  for (const r of schema.refs) {
    if (!has(r.table, r.column) || !has(r.refTable, r.refColumn)) throw new Error('relación hacia algo inexistente');
    const key = `${r.table}.${r.column}`;
    if (outgoing.has(key)) throw new Error('dos relaciones salientes');
    outgoing.add(key);
  }
}

/** Generador pseudoaleatorio con semilla (mulberry32). */
export function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomLines(next: () => number, count: number): string[] {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const table = () => pick(['a', 'b', 'c', 'd', 'Año', 'x y']);
  const column = () => pick(['id', 'a_id', 'nombre', 'codigo']);
  const type = () => pick(['bigint', 'integer', 'text', 'varchar(20)', 'numeric(12, 2)', 'uuid', 'double precision', 'x;']);
  const flags = () => pick(['', ' PK', ' NN', ' UQ', ' NN UQ']);
  const makers = [
    () => `TABLE ${table()}`,
    () => `COL ${table()}.${column()} ${type()}${flags()}`,
    () => `COL ${table()}.${column()} ${type()}${flags()}`,
    () => `REF ${table()}.${column()} > ${table()}.${column()}`,
    () => `REF ${table()}.${column()} > ${table()}.${column()}`,
    () => `UNREF ${table()}.${column()}`,
    () => `DROP ${table()}`,
    () => `DROP ${table()}.${column()}`,
    () => `RENAME ${table()} > ${table()}`,
    () => `RENAME ${table()}.${column()} > ${column()}`,
    () => (next() < 0.1 ? 'CLEAR' : 'SAY hola'),
    () => pick(['', 'COL', 'REF a >', '¿qué?', 'DROP', 'TABLE ñ', 'TABLE ***', 'COL a.b', '```', 'RENAME a >']),
  ];
  return Array.from({ length: count }, () => pick(makers)());
}
