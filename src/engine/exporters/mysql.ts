import type { Column } from '../types';
import { parsePgType, withArgs } from './pgTypes';
import { type ColumnContext, type Dialect, exportSql } from './sql';
import type { Exporter } from './types';

/** Un índice admite 3072 bytes: 768 caracteres en utf8mb4, repartidos entre las columnas de la clave. */
const MAX_KEY_CHARS = 768;
/** A partir de aquí un `varchar` no cabe en una fila. */
const MAX_VARCHAR = 16_000;

/** Conversión directa. El segundo valor indica que se pierde algo del tipo original. */
function convert(column: Column): { sql: string; lossy: boolean } {
  const { base, args, array, known } = parsePgType(column.type);
  const same = (sql: string) => ({ sql, lossy: false });
  const lossy = (sql: string) => ({ sql, lossy: true });

  if (array) return lossy('json');
  if (!known) return lossy('varchar(255)');
  switch (base) {
    case 'integer':
      return same('int');
    case 'numeric':
      // Sin precisión, `decimal` de MySQL descarta los decimales.
      return args ? same(`decimal(${args})`) : lossy('decimal(38,10)');
    case 'real':
      return same('float');
    case 'double precision':
      return same('double');
    case 'money':
      return same('decimal(19,2)');
    case 'varchar':
      return Number(args || 255) > MAX_VARCHAR ? lossy('longtext') : same(`varchar(${args || 255})`);
    case 'char':
      return Number(args || 1) > 255 ? same(`varchar(${args})`) : same(`char(${args || 1})`);
    case 'bytea':
      return same('longblob');
    case 'timestamp':
    case 'timestamptz':
      return same(withArgs('datetime', args));
    case 'timetz':
      return same(withArgs('time', args));
    case 'boolean':
      return same('tinyint(1)');
    case 'uuid':
      return same('char(36)');
    case 'jsonb':
      return same('json');
    case 'inet':
    case 'cidr':
      return same('varchar(45)');
    case 'macaddr':
      return same('varchar(17)');
    case 'interval':
      return lossy('varchar(64)');
    case 'varbit':
      return lossy('varchar(255)');
    case 'xml':
    case 'tsvector':
      return lossy('longtext');
    default:
      return same(withArgs(base, args));
  }
}

function type(column: Column, { table, key }: ColumnContext): ReturnType<Dialect['type']> {
  let { sql, lossy } = convert(column);
  if (key) {
    const parts = column.pk ? table.columns.filter((c) => c.pk).length : 1;
    const limit = Math.floor(MAX_KEY_CHARS / parts);
    const chars = Number(sql.match(/^(?:var)?char\((\d+)\)$/)?.[1] ?? 0);
    // Los tipos de tamaño libre no pueden formar parte de una clave.
    if (/^(text|longtext|longblob|json|point)$/.test(sql) || chars > limit) {
      sql = `varchar(${Math.min(chars || 255, limit)})`;
      lossy = true;
    }
  }
  return {
    sql,
    warning: lossy
      ? { code: 'type-changed', table: table.name, column: column.name, type: column.type, to: sql }
      : undefined,
  };
}

const isText = (sql: string): boolean => /^(var)?char\(/.test(sql);

const dialect: Dialect = {
  quote: (name) => `\`${name}\``,
  identity: 'AUTO_INCREMENT',
  allowsEmptyTables: false,
  type,
  // MySQL exige el mismo tipo; solo los textos pueden tener distinto largo.
  compatible: (a, b) => a === b || (isText(a) && isText(b)),
};

export const mysql: Exporter = {
  id: 'mysql',
  label: 'MySQL',
  extension: 'sql',
  export(schema, describe) {
    const { text, warnings } = exportSql(schema, dialect, describe);
    const hasTimezone = schema.tables.some((t) =>
      t.columns.some((c) => /^time(stamp)?tz$/.test(parsePgType(c.type).base)),
    );
    return { text, warnings: hasTimezone ? [...warnings, { code: 'timezone-lost' }] : warnings };
  },
};
