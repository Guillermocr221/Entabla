import { describe, expect, it } from 'vitest';
import { interpret, parseSpeech } from '../../src/engine/interpreter';
import { normalizeName } from '../../src/engine/names';
import { EMPTY_SCHEMA } from '../../src/engine/types';
import { assertConsistent, build, deepFreeze, dump, random, randomLines, run } from '../helpers';

const ignored = (line: string, start = EMPTY_SCHEMA) => {
  const step = interpret(start, line);
  expect(step.schema).toBe(start);
  return step.changes.map((c) => (c.kind === 'ignored' ? c.reason : c.kind));
};

describe('regla: función pura', () => {
  it('no modifica la entrada y devuelve el esquema y los cambios', () => {
    const before = deepFreeze(build('COL a.id bigint PK'));
    const copy = structuredClone(before);
    const { schema, changes } = interpret(before, 'COL a.nombre text');
    expect(before).toEqual(copy);
    expect(dump(schema)).toEqual(['a', 'a.id bigint PK NN', 'a.nombre text']);
    expect(changes).toEqual([{ kind: 'column-added', table: 'a', column: 'nombre' }]);
  });

  it('devuelve el mismo esquema cuando nada cambia', () => {
    const s = build('TABLE a\nCOL a.id bigint PK\nREF b.a_id > a.id');
    for (const line of ['TABLE a', 'COL a.id bigint PK', 'REF b.a_id > a.id', 'SAY hola', '', 'RENAME a > a']) {
      expect(interpret(s, line)).toEqual({ schema: s, changes: [] });
      expect(interpret(s, line).schema).toBe(s);
    }
  });
});

describe('regla: tipo con espacios y marcas desde el final', () => {
  it.each([
    ['double precision', 'double precision'],
    ['double precision NN', 'double precision NN'],
    ['numeric(12, 2) NN UQ', 'numeric(12, 2) NN UQ'],
    ['timestamp with time zone uq nn', 'timestamp with time zone NN UQ'],
    ['timestamp(3) with time zone', 'timestamp(3) with time zone'],
    ['bigint PK', 'bigint PK NN'],
    ['bigint FK NN', 'bigint NN'],
    ['text[]', 'text[]'],
  ])('COL a.b %s', (source, expected) => {
    expect(dump(build(`COL a.b ${source}`))).toEqual(['a', `a.b ${expected}`]);
  });

  it.each(['COL a.b', 'COL a.b PK', 'COL a.b x; drop', 'COL a.b numeric(1', "COL a.b enum('x')", `COL a.b ${'x'.repeat(61)}`])(
    'sin un tipo válido se ignora: %s',
    (line) => {
      expect(['invalid-type', 'unknown-command']).toContain(ignored(line)[0]);
    },
  );
});

describe('regla: COL sobre una columna existente la reemplaza', () => {
  it('cambia tipo y marcas, conserva el lugar y la relación', () => {
    const start = build('COL a.id bigint PK\nCOL b.a_id integer NN UQ\nCOL b.z text\nREF b.a_id > a.id');
    const { schema, changes } = run('COL b.a_id bigint', start);
    expect(dump(schema)).toEqual(['a', 'a.id bigint PK NN', 'b', 'b.a_id bigint', 'b.z text', 'b.a_id > a.id']);
    expect(changes).toEqual([{ kind: 'column-changed', table: 'b', column: 'a_id' }]);
  });
});

describe('regla: COL y REF crean lo que falte', () => {
  it('COL crea la tabla', () => {
    expect(run('COL a.b text').changes.map((c) => c.kind)).toEqual(['table-added', 'column-added']);
  });

  it('REF crea las dos tablas y las dos columnas', () => {
    const { schema, changes } = run('REF pedido.cliente_id > cliente.id');
    expect(dump(schema)).toEqual([
      'pedido',
      'pedido.cliente_id bigint',
      'cliente',
      'cliente.id bigint PK NN',
      'pedido.cliente_id > cliente.id',
    ]);
    expect(changes).toHaveLength(5);
  });

  it('la columna de origen copia el tipo de destino', () => {
    expect(dump(build('COL a.id uuid PK\nREF b.a_id > a.id'))).toContain('b.a_id uuid');
    expect(dump(build('COL a.id bigserial PK\nREF b.a_id > a.id'))).toContain('b.a_id bigint');
  });

  it('la columna de destino queda única si no puede ser la clave primaria', () => {
    expect(dump(build('REF a.codigo > b.codigo'))).toContain('b.codigo bigint NN UQ');
    expect(dump(build('COL b.otra bigint PK\nREF a.b_id > b.id'))).toContain('b.id bigint NN UQ');
  });
});

describe('regla: una sola relación saliente por columna', () => {
  it('un REF nuevo reemplaza al anterior', () => {
    const s = build('COL a.id bigint PK\nCOL b.id bigint PK\nREF c.x > a.id\nREF c.x > b.id');
    expect(s.refs).toEqual([{ table: 'c', column: 'x', refTable: 'b', refColumn: 'id' }]);
  });

  it('admite autorreferencia de tabla, pero no de la misma columna', () => {
    expect(build('REF a.padre_id > a.id').refs).toHaveLength(1);
    expect(ignored('REF a.id > a.id')).toEqual(['self-reference']);
  });
});

describe('regla: DROP, RENAME y UNREF actualizan las relaciones', () => {
  const start = build('COL a.id bigint PK\nREF b.a_id > a.id\nCOL b.id bigint PK\nREF c.b_id > b.id');

  it.each([
    ['DROP a', ['c.b_id > b.id']],
    ['DROP b', []],
    ['DROP b.a_id', ['c.b_id > b.id']],
    ['DROP a.id', ['c.b_id > b.id']],
    ['UNREF b.a_id', ['c.b_id > b.id']],
    ['RENAME b > z', ['z.a_id > a.id', 'c.b_id > z.id']],
    ['RENAME b.id > codigo', ['b.a_id > a.id', 'c.b_id > b.codigo']],
    ['RENAME b.a_id > dueno', ['b.dueno > a.id', 'c.b_id > b.id']],
    ['RENAME b.a_id > b.dueno', ['b.dueno > a.id', 'c.b_id > b.id']],
  ])('%s', (line, refs) => {
    const { schema } = run(line, start);
    expect(dump({ tables: [], refs: schema.refs })).toEqual(refs);
    assertConsistent(schema);
  });

  it('UNREF conserva la columna', () => {
    expect(dump(run('UNREF b.a_id', start).schema)).toContain('b.a_id bigint');
  });

  it('se ignora lo que no existe o choca con otro nombre', () => {
    for (const line of ['DROP z', 'DROP a.z', 'UNREF a.id', 'RENAME z > y', 'RENAME a.z > y']) {
      expect(ignored(line, start)).toEqual(['not-found']);
    }
    expect(ignored('RENAME a > b', start)).toEqual(['name-taken']);
    expect(ignored('RENAME b.id > a_id', start)).toEqual(['name-taken']);
  });

  it('CLEAR vacía todo', () => {
    expect(run('CLEAR', start)).toEqual({ schema: EMPTY_SCHEMA, changes: [{ kind: 'cleared' }] });
  });
});

describe('regla: nombres normalizados', () => {
  it.each([
    ['Año_Gestión', 'ano_gestion'],
    ['Niño', 'nino'],
    ['_código-postal_', 'codigo_postal'],
    ['¿?', ''],
    ['x'.repeat(80), 'x'.repeat(60)],
    [`${'x'.repeat(59)}_y`, 'x'.repeat(59)],
  ])('%s', (raw, expected) => expect(normalizeName(raw)).toBe(expected));

  it('se aplican en todos los comandos', () => {
    const s = build('TABLE Año\nCOL AÑO.Gestión text\nREF Día.Año_id > año.Id\nRENAME DÍA > Jornada');
    expect(dump(s)).toEqual([
      'ano', 'ano.gestion text', 'ano.id bigint PK NN', 'jornada', 'jornada.ano_id bigint', 'jornada.ano_id > ano.id',
    ]);
    expect(ignored('TABLE ¿?')).toEqual(['invalid-name']);
  });
});

describe('regla: una línea desconocida se ignora', () => {
  it.each(['Claro, aquí tienes:', 'SELECT 1', 'DROP', 'DROP la tabla a', 'REF a.b', 'CLEAR a', 'COL', 'RENAME a'])('%s', (line) => {
    expect(ignored(line)).toEqual(['unknown-command']);
  });

  it('tolera viñetas, comillas de código, minúsculas y espacios', () => {
    expect(dump(build('- `TABLE a`\n  col a.id bigint pk  \r\n```'))).toEqual(['a', 'a.id bigint PK NN']);
  });
});

describe('SAY y ASK', () => {
  it('se reconocen sin tocar el esquema', () => {
    expect(parseSpeech('SAY Hola: listo')).toEqual({ kind: 'say', text: 'Hola: listo' });
    expect(parseSpeech('ask: ¿Seguimos?')).toEqual({ kind: 'ask', text: '¿Seguimos?' });
    expect(parseSpeech('TABLE say')).toBeNull();
    expect(run('SAY hola\nASK ¿qué?')).toEqual({ schema: EMPTY_SCHEMA, changes: [] });
  });
});

describe('secuencias aleatorias con semilla', () => {
  it('nunca falla ni deja relaciones hacia algo inexistente', () => {
    for (let seed = 1; seed <= 300; seed++) {
      let schema = EMPTY_SCHEMA;
      for (const line of randomLines(random(seed), 60)) {
        schema = deepFreeze(interpret(schema, line).schema);
        try {
          assertConsistent(schema);
        } catch (e) {
          throw new Error(`semilla ${seed}, línea «${line}»: ${String(e)}`, { cause: e });
        }
      }
    }
  });
});
