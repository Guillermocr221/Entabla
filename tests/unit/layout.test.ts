import { describe, expect, it } from 'vitest';
import { layout, TABLE_WIDTH, tableHeight } from '../../src/engine/layout';
import { EMPTY_SCHEMA } from '../../src/engine/types';
import { RECORDINGS } from '../../src/recordings';
import { build } from '../helpers';

const xOf = (positions: ReturnType<typeof layout>, name: string) => positions[name]?.x ?? NaN;

describe('orden automático', () => {
  it('va de izquierda a derecha según las dependencias', () => {
    const p = layout(build(RECORDINGS[0]?.text ?? ''));
    expect(xOf(p, 'propietario')).toBeLessThan(xOf(p, 'mascota'));
    expect(xOf(p, 'mascota')).toBeLessThan(xOf(p, 'cita'));
    expect(xOf(p, 'veterinario')).toBe(xOf(p, 'propietario'));
  });

  it('ninguna tarjeta se encima, tampoco con muchas tablas', () => {
    const many = Array.from({ length: 30 }, (_, i) => `COL t${i}.id bigint PK\nCOL t${i}.b text`).join('\n');
    for (const schema of [...RECORDINGS.map((r) => build(r.text)), build(many)]) {
      const p = layout(schema);
      const boxes = schema.tables.map((t) => ({ x: p[t.name]?.x ?? NaN, y: p[t.name]?.y ?? NaN, h: tableHeight(t) }));
      boxes.forEach((a, i) =>
        boxes.slice(i + 1).forEach((b) => {
          const apart = Math.abs(a.x - b.x) >= TABLE_WIDTH || a.y + a.h <= b.y || b.y + b.h <= a.y;
          expect(apart).toBe(true);
        }),
      );
    }
  });

  it('admite ciclos y autorreferencias', () => {
    const p = layout(build('REF a.b_id > b.id\nREF b.c_id > c.id\nREF c.a_id > a.id\nREF a.padre_id > a.id'));
    expect(Object.keys(p)).toHaveLength(3);
    for (const point of Object.values(p)) expect(Number.isFinite(point.x + point.y)).toBe(true);
  });

  it('respeta las tablas fijadas', () => {
    const schema = build('REF b.a_id > a.id');
    const pinned = layout(schema, { a: { x: 999, y: -50 } });
    expect(pinned.a).toEqual({ x: 999, y: -50 });
    expect(pinned.b?.x).toBe(layout(schema).b?.x);
    expect(layout(EMPTY_SCHEMA)).toEqual({});
  });
});
