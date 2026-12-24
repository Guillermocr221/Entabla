import { MAX_NAME } from '../names';
import { type Column, findColumn, findTable, isUniqueAlone, type Ref, type Schema, type Table } from '../types';
import { isInteger, parsePgType } from './pgTypes';
import type { ExportResult, Warning } from './types';

/** Lo que cambia entre motores SQL. La estructura del archivo es común. */
export interface Dialect {
  quote(name: string): string;
  /** Escribe el tipo de una columna. `key` indica si participa en una clave o relación. */
  type(column: Column, context: ColumnContext): { sql: string; warning?: Warning | undefined };
  readonly identity: string;
  readonly allowsEmptyTables: boolean;
  /** Dos tipos ya convertidos pueden relacionarse con una clave foránea. */
  compatible(a: string, b: string): boolean;
}

export interface ColumnContext {
  readonly table: Table;
  readonly key: boolean;
}

export function exportSql(schema: Schema, dialect: Dialect, describe: (w: Warning) => string): ExportResult {
  const warnings: Warning[] = [];
  const blocks: string[] = [];
  const { quote } = dialect;

  const context = (table: Table, column: Column): ColumnContext => ({
    table,
    key:
      column.pk ||
      column.uq ||
      schema.refs.some(
        (r) =>
          (r.table === table.name && r.column === column.name) ||
          (r.refTable === table.name && r.refColumn === column.name),
      ),
  });

  for (const table of schema.tables) {
    if (table.columns.length === 0 && !dialect.allowsEmptyTables) {
      const warning: Warning = { code: 'empty-table', table: table.name };
      warnings.push(warning);
      blocks.push(`-- ${describe(warning)}`);
      continue;
    }
    const keys = table.columns.filter((c) => c.pk);
    const lines = table.columns.map((column) => {
      const { sql, warning } = dialect.type(column, context(table, column));
      if (warning) warnings.push(warning);
      const isRef = schema.refs.some((r) => r.table === table.name && r.column === column.name);
      const generated = column.pk && keys.length === 1 && !isRef && isPlainInteger(column);
      return [
        `  ${quote(column.name)} ${sql}`,
        column.nn || column.pk ? 'NOT NULL' : '',
        generated ? dialect.identity : '',
        column.uq && !(column.pk && keys.length === 1) ? 'UNIQUE' : '',
      ]
        .filter(Boolean)
        .join(' ');
    });
    if (keys.length) lines.push(`  PRIMARY KEY (${keys.map((c) => quote(c.name)).join(', ')})`);
    blocks.push(lines.length ? `CREATE TABLE ${quote(table.name)} (\n${lines.join(',\n')}\n);` : `CREATE TABLE ${quote(table.name)} ();`);
  }

  // Las claves foráneas van al final para admitir ciclos.
  const names = constraintNames(schema.refs);
  schema.refs.forEach((ref, i) => {
    const sql =
      `ALTER TABLE ${quote(ref.table)} ADD CONSTRAINT ${quote(names[i] ?? '')}\n` +
      `  FOREIGN KEY (${quote(ref.column)}) REFERENCES ${quote(ref.refTable)} (${quote(ref.refColumn)});`;
    const problem = refProblem(schema, ref, (table, column) => dialect.type(column, context(table, column)).sql, dialect);
    if (!problem) {
      blocks.push(sql);
      return;
    }
    warnings.push(problem);
    blocks.push([`-- ${describe(problem)}`, ...sql.split('\n').map((l) => `-- ${l}`)].join('\n'));
  });

  return { text: blocks.length ? blocks.join('\n\n') + '\n' : '', warnings };
}

function isPlainInteger(column: Column): boolean {
  const { base, array } = parsePgType(column.type);
  return isInteger(base) && !array;
}

/** Motivo por el que la base rechazaría la clave foránea, o `null` si es válida. */
export function refProblem(
  schema: Schema,
  ref: Ref,
  typeOf: (table: Table, column: Column) => string,
  { compatible }: Pick<Dialect, 'compatible'>,
): Warning | null {
  const table = findTable(schema, ref.table);
  const refTable = findTable(schema, ref.refTable);
  const column = findColumn(table, ref.column);
  const refColumn = findColumn(refTable, ref.refColumn);
  if (!table || !refTable || !column || !refColumn) return null;
  if (!isUniqueAlone(refTable, refColumn)) return { code: refColumn.pk ? 'fk-composite-key' : 'fk-not-unique', ...ref };
  if (!compatible(typeOf(table, column), typeOf(refTable, refColumn))) return { code: 'fk-type-mismatch', ...ref };
  return null;
}

/** `fk_tabla_columna`, con un sufijo estable si hay que cortarlo o si se repite. */
export function constraintNames(refs: readonly Ref[]): string[] {
  const used = new Set<string>();
  return refs.map((ref) => {
    const full = `fk_${ref.table}_${ref.column}`;
    let name = full;
    if (name.length > MAX_NAME || used.has(name)) {
      name = `${full.slice(0, MAX_NAME - 9)}_${hash(`${ref.table}.${ref.column}`)}`;
    }
    used.add(name);
    return name;
  });
}

/** FNV-1a de 32 bits: corto y siempre igual para el mismo texto. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
