import { beforeEach, describe, expect, it } from 'vitest';
import { buildRequest, MAX_TURNS, type Turn } from '../../src/ai/conversation';
import { type ChatMessage, ModelError, type ModelErrorCode, type ModelProvider, type ModelRequest } from '../../src/ai/provider';
import { RULES } from '../../src/ai/rules';
import { toCommands } from '../../src/engine/serialize';
import { EMPTY_SCHEMA } from '../../src/engine/types';
import { RECORDINGS } from '../../src/recordings';
import { DEMO } from '../../src/recordings/demo';
import { useApp } from '../../src/store';
import { parseProject } from '../../src/store/project';
import { build, random, randomLines } from '../helpers';

const initial = useApp.getState();
const app = () => useApp.getState();
const tables = () => app().schema.tables.map((t) => t.name);
const kinds = () => app().messages.map((m) => m.kind);

beforeEach(() => useApp.setState(initial, true));

/** Proveedor de mentira: guarda lo que recibe y contesta en trozos pequeños. */
function fake(answers: string[], fail?: ModelErrorCode) {
  const requests: ModelRequest[] = [];
  const provider: ModelProvider = {
    async *stream(request) {
      requests.push(request);
      const text = answers.shift() ?? '';
      yield { kind: 'usage', usage: { input: 100, output: 1 } };
      for (let i = 0; i < text.length; i += 7) yield { kind: 'text', text: text.slice(i, i + 7) };
      yield { kind: 'usage', usage: { input: 100, output: 20 } };
      if (fail) throw new ModelError(fail);
    },
  };
  const last = (): ChatMessage => requests.at(-1)?.messages.at(-1) as ChatMessage;
  return { provider, requests, last };
}

describe('esquema escrito con comandos', () => {
  it.each(RECORDINGS)('$id: ida y vuelta', ({ text }) => {
    expect(build(toCommands(build(text)))).toEqual(build(text));
  });

  it('ida y vuelta con 200 esquemas aleatorios', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const schema = build(randomLines(random(seed), 60).join('\n'));
      expect(build(toCommands(schema)), `semilla ${seed}`).toEqual(schema);
    }
  });
});

describe('pedido a Claude', () => {
  const turn = (n: number): Turn => ({ user: `pedido ${n}`, assistant: `SAY respuesta ${n}` });

  it('lleva las reglas, los últimos 8 turnos, el esquema completo y el pedido', () => {
    const turns = Array.from({ length: 11 }, (_, i) => turn(i));
    const { system, messages } = buildRequest(turns, build('COL a.id bigint PK'), 'agrega b');
    expect(system).toBe(RULES);
    expect(messages).toHaveLength(MAX_TURNS * 2 + 1);
    expect(messages[0]).toEqual({ role: 'user', content: 'pedido 3' });
    expect(messages.at(-2)).toEqual({ role: 'assistant', content: 'SAY respuesta 10' });
    expect(messages.at(-1)).toEqual({
      role: 'user',
      content: 'Esquema actual:\nTABLE a\nCOL a.id bigint PK\n\nPedido del usuario:\nagrega b',
    });
    expect(messages.every((m, i) => m.role === (i % 2 ? 'assistant' : 'user'))).toBe(true);
  });

  it('indica que el esquema está vacío', () => {
    expect(buildRequest([], EMPTY_SCHEMA, 'hola').messages[0]?.content).toContain('Esquema actual:\n(vacío)');
  });
});

describe('conversación', () => {
  it('crea una tienda, pide tres cambios, deshace uno y sigue sin perder el esquema', async () => {
    const store = RECORDINGS.find((r) => r.id === 'store')?.text ?? '';
    const { provider, requests, last } = fake([
      store,
      'SAY Agrego marcas.\nTABLE marca\nCOL marca.id bigint PK',
      'SAY Agrego cupones.\nTABLE cupon\nCOL cupon.id bigint PK',
      'SAY Agrego reseñas.\nTABLE resena\nCOL resena.id bigint PK',
      'SAY Agrego envíos.\nTABLE envio\nCOL envio.id bigint PK\nCOL envio.pedido_id bigint NN\nREF envio.pedido_id > pedido.id',
    ]);
    await app().send('una tienda online', provider);
    await app().send('agrega marcas', provider);
    await app().send('agrega cupones', provider);
    await app().send('agrega reseñas', provider);
    expect(app().history.past).toHaveLength(4);
    app().undo();
    expect(tables()).not.toContain('resena');

    const before = app().schema;
    await app().send('agrega envíos', provider);
    // Claude recibe el esquema ya deshecho, el aviso y sus respuestas originales.
    expect(last().content).toContain('usé Deshacer');
    expect(last().content).toContain(toCommands(before));
    expect(last().content).not.toContain('resena');
    expect(requests.at(-1)?.messages[1]?.content).toBe(store);
    expect(tables()).toEqual(['cliente', 'categoria', 'producto', 'pedido', 'pedido_detalle', 'marca', 'cupon', 'envio']);
    expect(app().usage).toEqual({ input: 500, output: 100 });
    expect(app().phase).toBe('idle');
  });

  it('una pregunta se contesta sin cambiar nada ni sumar un paso de deshacer', async () => {
    await app().send('¿qué es una FK?', fake(['SAY Es una columna que apunta a otra tabla.']).provider);
    expect(kinds()).toEqual(['user', 'say']);
    expect(app().history.past).toHaveLength(0);
    expect(app().turns).toHaveLength(1);
  });

  it('un error a mitad de la respuesta conserva las líneas completas y lo explica', async () => {
    const { provider, last } = fake(['SAY Va.\nTABLE a\nCOL a.id bigint PK\nCOL a.total num', 'SAY Ok.'], 'cut-off');
    await app().send('algo', provider);
    expect(app().schema).toEqual(build('COL a.id bigint PK'));
    expect(app().messages.at(-1)).toMatchObject({ kind: 'error', code: 'cut-off' });
    expect(app().turns[0]).toEqual({ user: 'algo', assistant: 'SAY Va.\nTABLE a\nCOL a.id bigint PK', note: 'interrupted' });
    expect(app().draft).toBe('');
    app().undo();
    expect(tables()).toEqual([]);
    app().redo();
    await app().send('sigue', provider);
    expect(last().content).toContain('usé Rehacer');
  });

  it('si no llegó nada, el pedido vuelve a la caja y no entra al historial', async () => {
    await app().send('  una tienda ', fake([''], 'network').provider);
    expect(app().draft).toBe('una tienda');
    expect(app().turns).toEqual([]);
    expect(kinds()).toEqual(['user', 'error']);
  });

  it('avisa si la respuesta no trae ningún comando', async () => {
    await app().send('hola', fake(['Claro, aquí tienes']).provider);
    expect(app().messages.at(-1)).toMatchObject({ kind: 'error', code: 'unreadable' });
  });

  it('Parar corta la llamada, descarta lo pendiente y deja lo dibujado', async () => {
    let signal: AbortSignal | undefined;
    const provider: ModelProvider = {
      async *stream(request) {
        signal = request.signal;
        yield { kind: 'text', text: 'SAY Va.\nTABLE a\nTAB' };
        await new Promise<void>((resolve) => request.signal.addEventListener('abort', () => resolve()));
      },
    };
    const sent = app().send('algo', provider);
    await expect.poll(tables).toEqual(['a']);
    expect(app().busy).toBe(true);
    // Mientras responde no se puede enviar, deshacer ni renombrar.
    await app().send('otro', fake(['TABLE z']).provider);
    app().undo();
    app().rename('a', null, 'b');
    app().stop();
    await sent;
    expect(signal?.aborted).toBe(true);
    expect(tables()).toEqual(['a']);
    expect(kinds()).toEqual(['user', 'say', 'stopped']);
    expect(app().turns[0]).toEqual({ user: 'algo', assistant: 'SAY Va.\nTABLE a', note: 'interrupted' });
  });

  it('no envía ni conserva una clave pegada en el mensaje', async () => {
    const { provider, requests } = fake(['SAY hola']);
    await app().send('mi clave es sk-ant-api03-falsa-para-pruebas', provider);
    expect(requests).toHaveLength(0);
    expect(JSON.stringify(app())).not.toContain('sk-ant');
    expect(app().messages.at(-1)).toMatchObject({ code: 'key-in-message' });
  });

  it('En blanco empieza otra conversación para Claude, pero se puede deshacer', async () => {
    const { provider, requests } = fake(['TABLE a', 'TABLE b']);
    await app().send('uno', provider);
    app().clear();
    await app().send('dos', provider);
    expect(requests.at(-1)?.messages).toHaveLength(1);
    app().undo();
    app().undo();
    expect(tables()).toEqual(['a']);
  });
});

describe('demostración', () => {
  it('avanza turno a turno, vuelve a empezar y se va sin dejar rastro', async () => {
    for (let i = 1; i <= DEMO.length; i++) {
      await app().playDemo();
      expect(app().demo).toBe(i);
      expect(kinds()).not.toContain('error');
    }
    expect(tables()).toEqual(['propietario', 'veterinario', 'mascota', 'cita', 'vacuna', 'dosis', 'telefono']);
    expect(app().draft).toBe('');
    await app().playDemo();
    expect(tables()).toHaveLength(4);
    await app().leaveDemo();
    expect(app()).toMatchObject({ demo: null, turns: [], messages: [], schema: EMPTY_SCHEMA });
  });

  it('un mensaje enviado con la demostración a medias la cierra y no se pierde', async () => {
    const demo = app().playDemo();
    void app().leaveDemo();
    await app().send('clientes', fake(['SAY Va.\nTABLE cliente']).provider);
    await demo;
    expect(tables()).toEqual(['cliente']);
    expect(app()).toMatchObject({ demo: null, draft: '', busy: false });
    expect(kinds()).toEqual(['user', 'say']);
  });
});

describe('proyecto guardado', () => {
  it('ignora lo que no entiende y descarta datos inválidos', () => {
    expect(parseProject(null)).toBeNull();
    expect(parseProject('{"version":2}')).toBeNull();
    const project = parseProject(
      JSON.stringify({
        version: 1,
        schema: 'TABLE a\nCOL a.id bigint; DROP TABLE x\nCOL a.n text',
        pins: { a: { x: 1, y: 2 }, b: { x: 1, y: 1 }, c: 'no' },
        turns: [{ user: 'u', assistant: 'a', note: 'undo' }, { user: 1 }, null],
        messages: [{ kind: 'say', text: 'hola' }, { kind: 'raro', text: 'x' }],
      }),
    );
    expect(project).toEqual({
      schema: build('COL a.n text'),
      pins: { a: { x: 1, y: 2 } },
      turns: [{ user: 'u', assistant: 'a', note: 'undo' }],
      messages: [{ kind: 'say', text: 'hola' }],
      draft: '',
    });
  });
});
