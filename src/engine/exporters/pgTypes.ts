/** Tipo de PostgreSQL separado en partes y con sus sinónimos resueltos. */
export interface PgType {
  readonly base: string;
  readonly args: string;
  readonly array: string;
  readonly known: boolean;
}

const ALIASES: Record<string, string> = {
  int: 'integer',
  int2: 'smallint',
  int4: 'integer',
  int8: 'bigint',
  tinyint: 'smallint',
  mediumint: 'integer',
  serial: 'integer',
  smallserial: 'smallint',
  bigserial: 'bigint',
  decimal: 'numeric',
  float4: 'real',
  float8: 'double precision',
  float: 'double precision',
  double: 'double precision',
  bool: 'boolean',
  character: 'char',
  bpchar: 'char',
  'character varying': 'varchar',
  string: 'text',
  mediumtext: 'text',
  longtext: 'text',
  blob: 'bytea',
  longblob: 'bytea',
  datetime: 'timestamp',
  'timestamp without time zone': 'timestamp',
  'timestamp with time zone': 'timestamptz',
  'time without time zone': 'time',
  'time with time zone': 'timetz',
  'bit varying': 'varbit',
};

const KNOWN = new Set([
  ...['smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision', 'money', 'boolean'],
  ...['varchar', 'char', 'text', 'bytea', 'bit', 'varbit', 'uuid', 'json', 'jsonb', 'xml', 'tsvector', 'point'],
  ...['timestamp', 'timestamptz', 'date', 'time', 'timetz', 'interval', 'inet', 'cidr', 'macaddr'],
]);

const NO_ARGS = new Set(['smallint', 'integer', 'bigint', 'boolean', 'text', 'double precision', 'bytea']);

export function parsePgType(raw: string): PgType {
  const text = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  const m = text.match(/^([^([]*)(?:\(([^)]*)\))?([^[]*)((?:\[\d*\])*)$/);
  const name = `${m?.[1] ?? text} ${m?.[3] ?? ''}`.replace(/\s+/g, ' ').trim();
  const base = ALIASES[name] ?? name;
  const args = NO_ARGS.has(base) ? '' : (m?.[2] ?? '').split(',').map((a) => a.trim()).filter(Boolean).join(',');
  return { base, args, array: m?.[4] ?? '', known: KNOWN.has(base) };
}

export const withArgs = (base: string, args: string): string => (args ? `${base}(${args})` : base);

export const isInteger = (base: string): boolean => base === 'smallint' || base === 'integer' || base === 'bigint';
