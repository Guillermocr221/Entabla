import { describe, expect, it, vi } from 'vitest';
import { emptyHistory, MAX_STEPS, record, redo, undo } from '../../src/engine/history';
import { createLineSplitter } from '../../src/engine/lines';
import { createQueue, pauseFor } from '../../src/engine/queue';
import { EMPTY_SCHEMA, type Schema } from '../../src/engine/types';
import { RECORDINGS } from '../../src/recordings';
import { build, dump, random } from '../helpers';

function player(sleep: (ms: number) => Promise<void> = () => Promise.resolve()) {
  const seen: string[] = [];
  const log = vi.fn();
  let schema: Schema = EMPTY_SCHEMA;
  const queue = createQueue({
    getSchema: () => schema,
    onStep: (step) => {
      schema = step.schema;
      seen.push(...step.changes.map((c) => c.kind));
    },
    onSpeech: (s) => seen.push(`${s.kind}: ${s.text}`),
    sleep,
    log,
  });
  return { queue, seen, log, schema: () => schema };
}

describe('regla: la última línea puede llegar sin salto', () => {
  it('se procesa al cerrar el stream', () => {
    const lines = createLineSplitter();
    expect(lines.push('TABLE a\nCOL a.id big')).toEqual(['TABLE a']);
    expect(lines.push('int PK')).toEqual([]);
    expect(lines.end()).toEqual(['COL a.id bigint PK']);
    expect(lines.end()).toEqual([]);
  });

  it('se descarta si la respuesta se cortó', () => {
    const lines = createLineSplitter();
    lines.push('TABLE a\nCOL a.total numeric');
    lines.discard();
    expect(lines.end()).toEqual([]);
  });

  it('acepta saltos de Windows y líneas vacías', () => {
    expect(createLineSplitter().push('TABLE a\r\n\r\nTABLE b\r\n')).toEqual(['TABLE a', 'TABLE b']);
  });
});

describe('cola', () => {
  it('aplica un comando a la vez, con su pausa', async () => {
    const waits: number[] = [];
    const releases: (() => void)[] = [];
    const p = player((ms) => {
      waits.push(ms);
      return new Promise((r) => releases.push(r));
    });
    p.queue.push('SAY hola', 'TABLE a', 'COL a.id bigint PK');
    await vi.waitFor(() => expect(waits).toEqual([320]));
    expect(p.seen).toEqual(['say: hola', 'table-added']);
    releases.shift()?.();
    await vi.waitFor(() => expect(waits).toEqual([320, 85]));
    p.queue.close();
    releases.shift()?.();
    await p.queue.done;
    expect(dump(p.schema())).toEqual(['a', 'a.id bigint PK NN']);
  });

  it('espera líneas que llegan tarde', async () => {
    const p = player();
    p.queue.push('TABLE a');
    await vi.waitFor(() => expect(p.seen).toHaveLength(1));
    p.queue.push('TABLE b');
    p.queue.close();
    await p.queue.done;
    expect(p.schema().tables).toHaveLength(2);
  });

  it('al cancelar descarta lo pendiente y conserva lo aplicado', async () => {
    let release: () => void = () => undefined;
    const p = player(() => new Promise((r) => (release = r)));
    p.queue.push('TABLE a', 'TABLE b');
    await vi.waitFor(() => expect(p.seen).toHaveLength(1));
    p.queue.cancel();
    release();
    await p.queue.done;
    expect(dump(p.schema())).toEqual(['a']);
  });

  it('registra las líneas desconocidas y sigue', async () => {
    const p = player();
    p.queue.push('esto no es un comando', 'TABLE a');
    p.queue.close();
    await p.queue.done;
    expect(p.log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('unknown-command'), 'esto no es un comando');
    expect(p.schema().tables).toHaveLength(1);
  });

  it('se acelera con mucho texto pendiente', () => {
    const changes = [{ kind: 'table-added', table: 'a' }] as const;
    expect(pauseFor(changes, 41)).toBeLessThan(pauseFor(changes, 40));
    expect(pauseFor([], 0)).toBe(0);
  });
});

describe('historial', () => {
  it('deshace y rehace pasos completos', () => {
    const h = record(record(emptyHistory<string>(), 'a'), 'b');
    const back = undo(h, 'c');
    expect(back?.state).toBe('b');
    const forward = back && redo(back.history, back.state);
    expect(forward?.state).toBe('c');
    expect(forward?.history).toEqual(h);
    expect(undo(emptyHistory(), 'x')).toBeNull();
    expect(redo(h, 'x')).toBeNull();
  });

  it('un paso nuevo borra lo rehacible y hay un máximo', () => {
    const back = undo(record(emptyHistory<number>(), 1), 2);
    expect(record(back?.history ?? emptyHistory<number>(), 1).future).toEqual([]);
    let h = emptyHistory<number>();
    for (let i = 0; i < MAX_STEPS + 5; i++) h = record(h, i);
    expect(h.past).toHaveLength(MAX_STEPS);
    expect(h.past[0]).toBe(5);
  });
});

describe('turnos grabados', () => {
  it.each(RECORDINGS)('$id: el resultado no depende de cómo se corte el texto', async ({ text }) => {
    const expected = build(text);
    for (let seed = 1; seed <= 20; seed++) {
      const next = random(seed);
      const p = player();
      const lines = createLineSplitter();
      for (let i = 0; i < text.length; ) {
        const size = 1 + Math.floor(next() * 40);
        p.queue.push(...lines.push(text.slice(i, i + size)));
        i += size;
      }
      p.queue.push(...lines.end());
      p.queue.close();
      await p.queue.done;
      expect(p.schema()).toEqual(expected);
      expect(p.log).not.toHaveBeenCalled();
    }
  });

  it('la tienda usa todos los comandos', () => {
    const used = new Set(RECORDINGS.find((r) => r.id === 'store')?.text.split('\n').map((l) => l.split(' ')[0]));
    expect([...used].sort()).toEqual(['ASK', 'CLEAR', 'COL', 'DROP', 'REF', 'RENAME', 'SAY', 'TABLE', 'UNREF']);
  });

  it('la tienda termina como se espera', () => {
    const s = build(RECORDINGS.find((r) => r.id === 'store')?.text ?? '');
    expect(s.tables.map((t) => t.name)).toEqual(['cliente', 'categoria', 'producto', 'pedido', 'pedido_detalle']);
    expect(dump(s)).toContain('producto.precio numeric(12, 2) NN');
    expect(dump({ tables: [], refs: s.refs })).toEqual([
      'categoria.padre_id > categoria.id',
      'producto.categoria_id > categoria.id',
      'pedido.cliente_id > cliente.id',
      'pedido_detalle.pedido_id > pedido.id',
      'pedido_detalle.producto_id > producto.id',
    ]);
  });
});
