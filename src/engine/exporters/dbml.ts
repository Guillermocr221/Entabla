import { type Column, findColumn, findTable, isUniqueAlone, type Schema, type Table } from '../types';
import { isInteger, parsePgType, withArgs } from './pgTypes';
import type { Exporter, Warning } from './types';

const quote = (name: string): string => `"${name}"`;

function typeText(column: Column): string {
  const { base, args, array } = parsePgType(column.type);
  const text = withArgs(base, args) + array;
  // Los tipos con espacios o corchetes necesitan comillas.
  return /^[a-z_][a-z0-9_]*(\([a-z0-9_,]+\))?$/.test(text) ? text : quote(text);
}

function columnLine(schema: Schema, table: Table, column: Column): string {
  const keys = table.columns.filter((c) => c.pk);
  const isRef = schema.refs.some((r) => r.table === table.name && r.column === column.name);
  const onlyKey = column.pk && keys.length === 1;
  const settings = [
    onlyKey ? 'pk' : '',
    onlyKey && !isRef && isInteger(parsePgType(column.type).base) ? 'increment' : '',
    column.nn && !onlyKey ? 'not null' : '',
    column.uq && !onlyKey ? 'unique' : '',
  ].filter(Boolean);
  return `  ${quote(column.name)} ${typeText(column)}${settings.length ? ` [${settings.join(', ')}]` : ''}`;
}

export const dbml: Exporter = {
  id: 'dbml',
  label: 'DBML',
  extension: 'dbml',
  export(schema, describe) {
    const warnings: Warning[] = [];
    const blocks: string[] = [];

    for (const table of schema.tables) {
      if (table.columns.length === 0) {
        const warning: Warning = { code: 'empty-table', table: table.name };
        warnings.push(warning);
        blocks.push(`// ${describe(warning)}`);
        continue;
      }
      const keys = table.columns.filter((c) => c.pk);
      const lines = table.columns.map((c) => columnLine(schema, table, c));
      if (keys.length > 1) {
        lines.push('', '  indexes {', `    (${keys.map((c) => quote(c.name)).join(', ')}) [pk]`, '  }');
      }
      blocks.push(`Table ${quote(table.name)} {\n${lines.join('\n')}\n}`);
    }

    // DBML no usa ALTER TABLE: cada relación es una línea `Ref`. `-` es uno a uno y `>` muchos a uno.
    const refs = schema.refs.map((r) => {
      const table = findTable(schema, r.table);
      const column = findColumn(table, r.column);
      const one = table && column && isUniqueAlone(table, column);
      return `Ref: ${quote(r.table)}.${quote(r.column)} ${one ? '-' : '>'} ${quote(r.refTable)}.${quote(r.refColumn)}`;
    });
    if (refs.length) blocks.push(refs.join('\n'));

    return { text: blocks.length ? blocks.join('\n\n') + '\n' : '', warnings };
  },
};
