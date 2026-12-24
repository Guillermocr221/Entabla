import { normalizeName } from './names';
import {
  type Change,
  type Column,
  EMPTY_SCHEMA,
  findColumn,
  findTable,
  type IgnoreReason,
  type Interpretation,
  type Ref,
  type Schema,
  type Table,
} from './types';

/** Letras, números, `_`, espacios, comas, paréntesis cerrados y corchetes. Nada que pueda cortar una sentencia SQL. */
const TYPE = /^[a-z][a-z0-9_ ]*(\([a-z0-9_, ]+\)[a-z0-9_ ]*)?(\[\d*\])*$/i;
const MAX_TYPE = 60;
const FLAG = /^(PK|NN|UQ|FK)$/i;

/**
 * Aplica una línea del protocolo a un esquema. Función pura: nunca modifica la entrada ni lanza errores.
 * `SAY`, `ASK` y las líneas vacías no cambian el esquema; lo que no se entiende vuelve como `ignored`.
 */
export function interpret(schema: Schema, rawLine: string): Interpretation {
  const line = cleanLine(rawLine);
  const nothing: Interpretation = { schema, changes: [] };
  const ignore = (reason: IgnoreReason): Interpretation => ({
    schema,
    changes: [{ kind: 'ignored', reason, line }],
  });

  if (!line || parseSpeech(line)) return nothing;

  let m: RegExpMatchArray | null;

  if ((m = line.match(/^TABLE\s+(\S+)/i))) {
    const name = normalizeName(group(m, 1));
    if (!name) return ignore('invalid-name');
    return new Draft(schema).table(name).done();
  }

  if ((m = line.match(/^COL\s+([^\s.]+)\.(\S+)\s+(.+)$/i))) {
    const table = normalizeName(group(m, 1));
    const name = normalizeName(group(m, 2));
    if (!table || !name) return ignore('invalid-name');

    const words = group(m, 3).trim().split(/\s+/);
    const flags = new Set<string>();
    while (words.length > 0 && FLAG.test(words.at(-1) ?? '')) flags.add((words.pop() ?? '').toUpperCase());
    const type = words.join(' ');
    if (!TYPE.test(type) || type.length > MAX_TYPE) return ignore('invalid-type');

    const pk = flags.has('PK');
    return new Draft(schema)
      .table(table)
      .column(table, { name, type, pk, nn: pk || flags.has('NN'), uq: flags.has('UQ') })
      .done();
  }

  if ((m = line.match(/^REF\s+([^\s.]+)\.([^\s>]+)\s*>\s*([^\s.]+)\.(\S+)/i))) {
    const ref: Ref = {
      table: normalizeName(group(m, 1)),
      column: normalizeName(group(m, 2)),
      refTable: normalizeName(group(m, 3)),
      refColumn: normalizeName(group(m, 4)),
    };
    if (!ref.table || !ref.column || !ref.refTable || !ref.refColumn) return ignore('invalid-name');
    if (ref.table === ref.refTable && ref.column === ref.refColumn) return ignore('self-reference');
    return new Draft(schema).ref(ref).done();
  }

  if ((m = line.match(/^UNREF\s+([^\s.]+)\.([^\s;]+)\s*;?$/i))) {
    const table = normalizeName(group(m, 1));
    const column = normalizeName(group(m, 2));
    const refs = schema.refs.filter((r) => !(r.table === table && r.column === column));
    if (refs.length === schema.refs.length) return ignore('not-found');
    return { schema: { ...schema, refs }, changes: [{ kind: 'ref-removed', table, column }] };
  }

  if ((m = line.match(/^DROP\s+([^\s.;]+)(?:\.([^\s;]+))?\s*;?$/i))) {
    const table = findTable(schema, normalizeName(group(m, 1)));
    if (!table) return ignore('not-found');
    if (m[2] === undefined) return dropTable(schema, table);
    const column = findColumn(table, normalizeName(m[2]));
    return column ? dropColumn(schema, table, column) : ignore('not-found');
  }

  if ((m = line.match(/^RENAME\s+([^\s.>]+)(?:\.([^\s>]+))?\s*>\s*([^\s;]+)\s*;?$/i))) {
    const table = findTable(schema, normalizeName(group(m, 1)));
    // Se admite también `RENAME tabla.columna > tabla.nuevo`.
    const to = normalizeName(group(m, 3).split('.').at(-1) ?? '');
    if (!to) return ignore('invalid-name');
    if (!table) return ignore('not-found');
    if (m[2] === undefined) {
      if (to === table.name) return nothing;
      return findTable(schema, to) ? ignore('name-taken') : renameTable(schema, table.name, to);
    }
    const column = findColumn(table, normalizeName(m[2]));
    if (!column) return ignore('not-found');
    if (to === column.name) return nothing;
    return findColumn(table, to) ? ignore('name-taken') : renameColumn(schema, table.name, column.name, to);
  }

  if (/^CLEAR\s*;?$/i.test(line)) {
    const empty = schema.tables.length === 0;
    return empty ? nothing : { schema: EMPTY_SCHEMA, changes: [{ kind: 'cleared' }] };
  }

  return ignore('unknown-command');
}

export interface Speech {
  readonly kind: 'say' | 'ask';
  readonly text: string;
}

/** Reconoce `SAY` y `ASK`, que hablan con la persona y no tocan el esquema. */
export function parseSpeech(rawLine: string): Speech | null {
  const m = cleanLine(rawLine).match(/^(SAY|ASK)\b\s*:?\s*(.*)$/i);
  return m ? { kind: group(m, 1).toLowerCase() === 'ask' ? 'ask' : 'say', text: group(m, 2) } : null;
}

/** Quita viñetas y comillas de código que el modelo pueda añadir por error. */
const cleanLine = (line: string): string => line.trim().replace(/^[-*`]+\s*/, '').replace(/`/g, '').trim();

const group = (m: RegExpMatchArray, i: number): string => m[i] ?? '';

/** Acumula los cambios de `TABLE`, `COL` y `REF`, que pueden crear lo que falte. */
class Draft {
  private readonly changes: Change[] = [];

  constructor(private schema: Schema) {}

  done(): Interpretation {
    return { schema: this.schema, changes: this.changes };
  }

  table(name: string): this {
    if (!findTable(this.schema, name)) {
      this.schema = { ...this.schema, tables: [...this.schema.tables, { name, columns: [] }] };
      this.changes.push({ kind: 'table-added', table: name });
    }
    return this;
  }

  column(tableName: string, column: Column): this {
    const old = findColumn(findTable(this.schema, tableName), column.name);
    if (old && JSON.stringify(old) === JSON.stringify(column)) return this;
    this.schema = mapTable(this.schema, tableName, (t) => ({
      ...t,
      columns: old ? t.columns.map((c) => (c === old ? column : c)) : [...t.columns, column],
    }));
    this.changes.push({ kind: old ? 'column-changed' : 'column-added', table: tableName, column: column.name });
    return this;
  }

  ref(ref: Ref): this {
    this.table(ref.table).table(ref.refTable);

    const target = findTable(this.schema, ref.refTable);
    if (!findColumn(target, ref.refColumn)) {
      // Para que la relación sea válida, la columna creada tiene que identificar la fila por sí sola.
      const pk = ref.refColumn === 'id' && !target?.columns.some((c) => c.pk);
      this.column(ref.refTable, { name: ref.refColumn, type: 'bigint', pk, nn: true, uq: !pk });
    }
    if (!findColumn(findTable(this.schema, ref.table), ref.column)) {
      const type = findColumn(findTable(this.schema, ref.refTable), ref.refColumn)?.type ?? 'bigint';
      this.column(ref.table, { name: ref.column, type: withoutSerial(type), pk: false, nn: false, uq: false });
    }

    const current = this.schema.refs.find((r) => r.table === ref.table && r.column === ref.column);
    if (current?.refTable === ref.refTable && current.refColumn === ref.refColumn) return this;
    this.schema = { ...this.schema, refs: [...this.schema.refs.filter((r) => r !== current), ref] };
    this.changes.push({ kind: 'ref-added', table: ref.table, column: ref.column });
    return this;
  }
}

/** Una clave foránea nunca genera sus propios valores. */
const withoutSerial = (type: string): string =>
  type.replace(/^bigserial$/i, 'bigint').replace(/^smallserial$/i, 'smallint').replace(/^serial$/i, 'integer');

const mapTable = (schema: Schema, name: string, fn: (t: Table) => Table): Schema => ({
  ...schema,
  tables: schema.tables.map((t) => (t.name === name ? fn(t) : t)),
});

function dropTable(schema: Schema, table: Table): Interpretation {
  return {
    schema: {
      tables: schema.tables.filter((t) => t !== table),
      refs: schema.refs.filter((r) => r.table !== table.name && r.refTable !== table.name),
    },
    changes: [{ kind: 'table-dropped', table: table.name }],
  };
}

function dropColumn(schema: Schema, table: Table, column: Column): Interpretation {
  const touches = (r: Ref) =>
    (r.table === table.name && r.column === column.name) ||
    (r.refTable === table.name && r.refColumn === column.name);
  return {
    schema: {
      tables: mapTable(schema, table.name, (t) => ({ ...t, columns: t.columns.filter((c) => c !== column) })).tables,
      refs: schema.refs.filter((r) => !touches(r)),
    },
    changes: [{ kind: 'column-dropped', table: table.name, column: column.name }],
  };
}

function renameTable(schema: Schema, from: string, to: string): Interpretation {
  const swap = (name: string) => (name === from ? to : name);
  return {
    schema: {
      tables: mapTable(schema, from, (t) => ({ ...t, name: to })).tables,
      refs: schema.refs.map((r) => ({ ...r, table: swap(r.table), refTable: swap(r.refTable) })),
    },
    changes: [{ kind: 'table-renamed', from, to }],
  };
}

function renameColumn(schema: Schema, table: string, from: string, to: string): Interpretation {
  return {
    schema: {
      tables: mapTable(schema, table, (t) => ({
        ...t,
        columns: t.columns.map((c) => (c.name === from ? { ...c, name: to } : c)),
      })).tables,
      refs: schema.refs.map((r) => ({
        ...r,
        column: r.table === table && r.column === from ? to : r.column,
        refColumn: r.refTable === table && r.refColumn === from ? to : r.refColumn,
      })),
    },
    changes: [{ kind: 'column-renamed', table, from, to }],
  };
}
