import { beforeEach, describe, expect, it } from 'vitest';
import { buildRequest } from '../../src/ai/conversation';
import { recordedProvider } from '../../src/ai/recorded';
import { EMPTY_SCHEMA } from '../../src/engine/types';
import { useApp } from '../../src/store';
import { EMPTY_PROJECT, MAX_VERSIONS, parseProject, type Project, serializeProject, titleOf } from '../../src/store/project';
import { build, random, randomLines } from '../helpers';

const initial = useApp.getState();
const app = () => useApp.getState();
const tables = () => app().schema.tables.map((t) => t.name);
const turn = (user: string, answer: string) => app().send(user, recordedProvider(answer));

beforeEach(() => useApp.setState(initial, true));

describe('versiones', () => {
  it('cada turno que cambia el esquema deja una versión', async () => {
    await turn('una tienda', 'SAY Va.\nTABLE producto');
    await turn('¿qué es una clave?', 'SAY Identifica una fila.');
    await turn('agrega marca', 'SAY Va.\nTABLE marca');
    expect(app().versions.map((v) => [v.label, v.schema.tables.length])).toEqual([
      ['una tienda', 1],
      ['agrega marca', 2],
    ]);
  });

  it('volver a una se puede deshacer, conserva la conversación y Claude se entera', async () => {
    await turn('una tienda', 'SAY Va.\nTABLE producto');
    await turn('agrega marca', 'SAY Va.\nTABLE marca');
    app().restore(app().versions[0] as (typeof initial.versions)[number]);
    expect(tables()).toEqual(['producto']);
    expect(app().turns).toHaveLength(2);
    expect(app().versions).toHaveLength(2);
    const last = buildRequest(app().turns, app().schema, 'sigue', 'es').messages.at(-1)?.content;
    expect(last).toContain('volví a una versión anterior');
    expect(last).not.toContain('marca');
    app().undo();
    expect(tables()).toEqual(['producto', 'marca']);
  });

  it('la demostración no deja versiones y abrir un proyecto la cierra', async () => {
    const demo = app().playDemo();
    await app().halt();
    await demo;
    expect(app().versions).toEqual([]);
    app().open({ ...EMPTY_PROJECT, name: 'Mío' });
    expect(app()).toMatchObject({ demo: null, name: 'Mío', messages: [], busy: false });
  });
});

describe('formato del proyecto', () => {
  it('ida y vuelta conserva todo', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const schema = build(randomLines(random(seed), 40).join('\n'));
      const pins = Object.fromEntries(schema.tables.slice(0, 2).map((t) => [t.name, { x: seed, y: -1.5 }]));
      const project: Project = {
        name: 'Tienda',
        schema,
        pins,
        turns: [{ user: 'u', assistant: 'SAY a', note: 'restored' }],
        messages: [{ kind: 'user', text: 'u' }, { kind: 'say', text: 'a' }],
        versions: [{ at: 1_700_000_000_000, label: 'u', schema, pins }],
        draft: 'a medias',
      };
      expect(parseProject(serializeProject(project))).toEqual(project);
    }
  });

  it('ignora lo que no entiende y descarta datos inválidos', () => {
    const project = parseProject(
      JSON.stringify({
        version: 1,
        schema: 'TABLE a\nCOL a.id bigint; DROP TABLE x\nCOL a.n text',
        pins: { a: { x: 1, y: 2 }, b: { x: 1, y: 1 }, c: 'no' },
        turns: [{ user: 'u', assistant: 'a', note: 'undo' }, { user: 1 }, null],
        messages: [{ kind: 'say', text: 'hola' }, { kind: 'raro', text: 'x' }],
        versions: [{ at: 5, label: 'v', schema: 'TABLE a', pins: null }, { at: 1e99, label: 'v', schema: '' }, { at: 'ayer' }],
      }),
    );
    expect(project).toEqual({
      name: '',
      schema: build('COL a.n text'),
      pins: { a: { x: 1, y: 2 } },
      turns: [{ user: 'u', assistant: 'a', note: 'undo' }],
      messages: [{ kind: 'say', text: 'hola' }],
      versions: [{ at: 5, label: 'v', schema: build('TABLE a'), pins: {} }],
      draft: '',
    });
  });

  it('distingue un archivo ajeno de uno más nuevo', () => {
    for (const text of ['', '{', 'null', '[]', '{"a":1}', '{"version":1}']) expect(parseProject(text)).toBe('not-a-project');
    expect(parseProject('{"version":2,"schema":""}')).toBe('newer');
  });

  it('nunca incluye una clave, esté donde esté', () => {
    const key = 'sk-ant-api03-falsa-para-pruebas';
    const json = serializeProject({
      ...EMPTY_PROJECT,
      name: key,
      draft: `mi clave es ${key}`,
      messages: [{ kind: 'say', text: `no compartas ${key}` }],
      versions: [{ at: 1, label: key, schema: EMPTY_SCHEMA, pins: {} }],
    });
    expect(json).not.toContain('sk-ant');
    expect(typeof parseProject(json)).toBe('object');
  });

  it('limita las versiones a las más recientes', () => {
    const versions = Array.from({ length: MAX_VERSIONS + 5 }, (_, at) => ({ at, label: 'v', schema: EMPTY_SCHEMA, pins: {} }));
    const project = parseProject(serializeProject({ ...EMPTY_PROJECT, versions })) as Project;
    expect([project.versions.length, project.versions[0]?.at]).toEqual([MAX_VERSIONS, 5]);
  });

  it('sin nombre se llama como su primer pedido, recortado por palabras', () => {
    const messages = [{ kind: 'say', text: 'x' }, { kind: 'user', text: 'una tienda online con pedidos, pagos, envíos y devoluciones' }];
    expect(titleOf({ name: '', messages })).toBe('una tienda online con pedidos, pagos, envíos y…');
    expect(titleOf({ name: 'Tienda', messages })).toBe('Tienda');
    expect(titleOf({ name: '', messages: [] })).toBe('');
  });
});
