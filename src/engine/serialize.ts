import type { Schema } from './types';

/**
 * Escribe el esquema con los comandos `TABLE`, `COL` y `REF`. Al interpretarlos se obtiene el mismo esquema.
 * Las relaciones van al final para no alterar el orden de las tablas.
 */
export function toCommands(schema: Schema): string {
  const tables = schema.tables.flatMap((t) => [
    `TABLE ${t.name}`,
    ...t.columns.map((c) => `COL ${t.name}.${c.name} ${c.type}${c.pk ? ' PK' : c.nn ? ' NN' : ''}${c.uq ? ' UQ' : ''}`),
  ]);
  const refs = schema.refs.map((r) => `REF ${r.table}.${r.column} > ${r.refTable}.${r.refColumn}`);
  return [...tables, ...refs].join('\n');
}
