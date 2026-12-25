import { toCommands } from '../engine/serialize';
import type { Schema } from '../engine/types';
import type { Lang } from '../i18n';
import type { ChatMessage, ModelRequest } from './provider';
import { RULES } from './rules';

/** Lo que pasó después de un turno y Claude no puede deducir de su propia respuesta. */
export type TurnNote = 'undo' | 'redo' | 'restored' | 'interrupted';

export interface Turn {
  readonly user: string;
  /** Respuesta original, con sus comandos, para que Claude mantenga el formato. */
  readonly assistant: string;
  readonly note?: TurnNote;
}

export const MAX_TURNS = 8;

interface Wording {
  readonly notes: Record<TurnNote, string>;
  readonly schema: string;
  readonly empty: string;
  readonly request: string;
}

/** Lo que la app le dice a Claude junto a cada pedido, en el mismo idioma que las reglas. */
const WORDING: Record<Lang, Wording> = {
  es: {
    notes: {
      undo: '(Después usé Deshacer. Solo vale el esquema actual.)',
      redo: '(Después usé Rehacer. Solo vale el esquema actual.)',
      restored: '(Después volví a una versión anterior del diseño. Solo vale el esquema actual.)',
      interrupted: '(Tu respuesta anterior quedó a medias. Solo vale el esquema actual.)',
    },
    schema: 'Esquema actual:',
    empty: '(vacío)',
    request: 'Pedido del usuario:',
  },
  en: {
    notes: {
      undo: '(Afterwards I used Undo. Only the current schema counts.)',
      redo: '(Afterwards I used Redo. Only the current schema counts.)',
      restored: '(Afterwards I went back to an earlier version of the design. Only the current schema counts.)',
      interrupted: '(Your previous reply was cut short. Only the current schema counts.)',
    },
    schema: 'Current schema:',
    empty: '(empty)',
    request: 'User request:',
  },
};

export const annotate = (turns: readonly Turn[], note: TurnNote): readonly Turn[] =>
  turns.map((t, i) => (i === turns.length - 1 ? { ...t, note } : t));

/** Reglas, últimos turnos, esquema actual completo y pedido. */
export function buildRequest(turns: readonly Turn[], schema: Schema, text: string, lang: Lang): Omit<ModelRequest, 'signal'> {
  const words = WORDING[lang];
  const noteBefore = (i: number) => {
    const note = turns[i - 1]?.note;
    return note ? `${words.notes[note]}\n\n` : '';
  };
  const first = Math.max(0, turns.length - MAX_TURNS);
  const past = turns.slice(first).flatMap((t, i): ChatMessage[] => [
    { role: 'user', content: noteBefore(first + i) + t.user },
    { role: 'assistant', content: t.assistant },
  ]);
  const now = `${noteBefore(turns.length)}${words.schema}\n${toCommands(schema) || words.empty}\n\n${words.request}\n${text}`;
  return { system: RULES[lang], messages: [...past, { role: 'user', content: now }] };
}
