import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import type { Exporter } from '../../src/engine/exporters';
import { mysql } from '../../src/engine/exporters/mysql';
import { postgres } from '../../src/engine/exporters/postgres';
import type { Schema } from '../../src/engine/types';
import { randomSchemas, SCHEMAS } from '../schemas';

/**
 * Ejecuta el SQL exportado en bases reales. Antes: `npm run db:up`.
 * Cada esquema va en su propio espacio, dentro de una sola conexión, para que sea rápido.
 */
interface Engine {
  readonly exporter: Exporter;
  readonly command: readonly string[];
  open(space: string): string;
  close(space: string): string;
  countKeys(space: string): string;
}

const ENGINES: readonly Engine[] = [
  {
    exporter: postgres,
    command: ['postgres', 'psql', '-U', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1'],
    open: (s) => `CREATE SCHEMA ${s}; SET search_path = ${s};`,
    close: (s) => `SET client_min_messages = warning; DROP SCHEMA ${s} CASCADE;`,
    countKeys: (s) =>
      `SELECT '${s}=' || count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE c.contype = 'f' AND n.nspname = '${s}';`,
  },
  {
    exporter: mysql,
    command: ['mysql', 'mysql', '-h127.0.0.1', '-uroot', '-pentabla', '-N', '-B'],
    open: (s) => `CREATE DATABASE ${s}; USE ${s};`,
    close: (s) => `DROP DATABASE ${s};`,
    countKeys: (s) =>
      `SELECT CONCAT('${s}=', COUNT(*)) FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY' AND table_schema = '${s}';`,
  },
];

function execute(command: readonly string[], sql: string): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['compose', 'exec', '-T', ...command]);
    let out = '';
    let err = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out, err }));
    child.stdin.end(sql);
  });
}

const run = Date.now().toString(36);

describe.concurrent.each(ENGINES)('$exporter.label real', (engine) => {
  async function check(prefix: string, schemas: readonly Schema[]) {
    const expected: string[] = [];
    const sql = schemas.flatMap((schema, i) => {
      const space = `${prefix}_${run}_${i}`;
      const result = engine.exporter.export(schema, (w) => w.code);
      const invalid = result.warnings.filter((w) => w.code.startsWith('fk-')).length;
      expected.push(`${space}=${schema.refs.length - invalid}`);
      return [engine.open(space), result.text, engine.countKeys(space), engine.close(space)];
    });
    const { code, out, err } = await execute(engine.command, sql.join('\n'));
    expect(code, err).toBe(0);
    // Además de no fallar, crea todas las claves foráneas válidas.
    expect(out.trim().split(/\r?\n/)).toEqual(expected);
  }

  it.concurrent.each(Object.entries(SCHEMAS))('ejecuta «%s»', (name, schema) => check(name, [schema]));

  it.concurrent('ejecuta 60 esquemas aleatorios', () => check('azar', randomSchemas(60)));
});
