import { afterEach, describe, expect, it } from 'vitest';
import { RULES } from '../../src/ai/rules';
import { EXPORTERS } from '../../src/engine/exporters';
import { interpret } from '../../src/engine/interpreter';
import { EMPTY_SCHEMA } from '../../src/engine/types';
import { type Lang, LANGUAGES, preferredLanguage, useLanguage } from '../../src/i18n';
import { DEMO } from '../../src/recordings/demo';
import { useApp } from '../../src/store';

const LANGS = Object.keys(LANGUAGES) as Lang[];

afterEach(() => useLanguage.setState({ lang: 'es' }));

it('elige el primer idioma del navegador que conoce y, si no hay, inglés', () => {
  expect(preferredLanguage(['es-419', 'en'])).toBe('es');
  expect(preferredLanguage(['fr-FR', 'es', 'en'])).toBe('es');
  expect(preferredLanguage(['en-US', 'es'])).toBe('en');
  expect(preferredLanguage(['pt-BR'])).toBe('en');
  expect(preferredLanguage([])).toBe('en');
});

describe.each(LANGS)('en «%s»', (lang) => {
  it('las reglas traen todos los comandos del protocolo', () => {
    for (const command of ['SAY', 'TABLE', 'COL', 'REF', 'UNREF', 'DROP', 'RENAME', 'CLEAR', 'ASK']) {
      expect(RULES[lang]).toMatch(new RegExp(`^${command}\\b`, 'm'));
    }
  });

  it('la demostración se dibuja entera, sin líneas ignoradas, y se exporta sin avisos en PostgreSQL', () => {
    let schema = EMPTY_SCHEMA;
    for (const line of DEMO[lang].flatMap((turn) => turn.text.split('\n'))) {
      const step = interpret(schema, line);
      expect(step.changes.filter((c) => c.kind === 'ignored'), line).toEqual([]);
      schema = step.schema;
    }
    expect(schema.tables).toHaveLength(7);
    expect(EXPORTERS[0]?.export(schema, LANGUAGES[lang].messages.warning).warnings).toEqual([]);
  });
});

it('en inglés, Claude recibe las reglas, el esquema y los avisos en inglés', async () => {
  useLanguage.setState({ lang: 'en' });
  const requests: { system: string; messages: readonly { content: string }[] }[] = [];
  const provider = {
    async *stream(request: (typeof requests)[number]) {
      requests.push(request);
      yield { kind: 'text' as const, text: 'SAY Done.\nTABLE client' };
    },
  };
  await useApp.getState().send('clients', provider);
  useApp.getState().undo();
  await useApp.getState().send('again', provider);
  expect(requests[1]?.system).toBe(RULES.en);
  const last = requests[1]?.messages.at(-1)?.content ?? '';
  expect(last).toContain('Afterwards I used Undo');
  expect(last).toContain('Current schema:\n(empty)\n\nUser request:\nagain');
  expect(JSON.stringify(requests)).not.toContain('Esquema');
});
