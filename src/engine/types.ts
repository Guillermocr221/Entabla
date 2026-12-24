/** Modelo de datos del motor. No guarda nada de pantalla: ni posiciones ni resaltados. */

export interface Column {
  readonly name: string;
  /** Tipo de PostgreSQL tal como llegó, por ejemplo `numeric(12, 2)`. */
  readonly type: string;
  readonly pk: boolean;
  readonly nn: boolean;
  readonly uq: boolean;
}

export interface Table {
  readonly name: string;
  readonly columns: readonly Column[];
}

/** Relación saliente: `table.column` apunta a `refTable.refColumn`. */
export interface Ref {
  readonly table: string;
  readonly column: string;
  readonly refTable: string;
  readonly refColumn: string;
}

export interface Schema {
  readonly tables: readonly Table[];
  readonly refs: readonly Ref[];
}

export const EMPTY_SCHEMA: Schema = { tables: [], refs: [] };

export type IgnoreReason =
  | 'unknown-command'
  | 'invalid-name'
  | 'invalid-type'
  | 'not-found'
  | 'name-taken'
  | 'self-reference';

export type Change =
  | { readonly kind: 'table-added'; readonly table: string }
  | { readonly kind: 'table-dropped'; readonly table: string }
  | { readonly kind: 'table-renamed'; readonly from: string; readonly to: string }
  | { readonly kind: 'column-added'; readonly table: string; readonly column: string }
  | { readonly kind: 'column-changed'; readonly table: string; readonly column: string }
  | { readonly kind: 'column-dropped'; readonly table: string; readonly column: string }
  | { readonly kind: 'column-renamed'; readonly table: string; readonly from: string; readonly to: string }
  | { readonly kind: 'ref-added'; readonly table: string; readonly column: string }
  | { readonly kind: 'ref-removed'; readonly table: string; readonly column: string }
  | { readonly kind: 'cleared' }
  | { readonly kind: 'ignored'; readonly reason: IgnoreReason; readonly line: string };

export interface Interpretation {
  readonly schema: Schema;
  readonly changes: readonly Change[];
}

export const findTable = (schema: Schema, name: string): Table | undefined =>
  schema.tables.find((t) => t.name === name);

export const findColumn = (table: Table | undefined, name: string): Column | undefined =>
  table?.columns.find((c) => c.name === name);

export const sameSchema = (a: Schema, b: Schema): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/** La columna identifica por sí sola una fila: es única o es la única clave primaria. */
export function isUniqueAlone(table: Table, column: Column): boolean {
  return column.uq || (column.pk && table.columns.filter((c) => c.pk).length === 1);
}
