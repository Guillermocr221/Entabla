import { toCommands } from '../engine/serialize';
import type { Schema } from '../engine/types';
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

const NOTES: Record<TurnNote, string> = {
  undo: '(Después usé Deshacer. Solo vale el esquema actual.)',
  redo: '(Después usé Rehacer. Solo vale el esquema actual.)',
  restored: '(Después volví a una versión anterior del diseño. Solo vale el esquema actual.)',
  interrupted: '(Tu respuesta anterior quedó a medias. Solo vale el esquema actual.)',
};

export const annotate = (turns: readonly Turn[], note: TurnNote): readonly Turn[] =>
  turns.map((t, i) => (i === turns.length - 1 ? { ...t, note } : t));

/** Reglas, últimos turnos, esquema actual completo y pedido. */
export function buildRequest(turns: readonly Turn[], schema: Schema, text: string): Omit<ModelRequest, 'signal'> {
  const noteBefore = (i: number) => {
    const note = turns[i - 1]?.note;
    return note ? `${NOTES[note]}\n\n` : '';
  };
  const first = Math.max(0, turns.length - MAX_TURNS);
  const past = turns.slice(first).flatMap((t, i): ChatMessage[] => [
    { role: 'user', content: noteBefore(first + i) + t.user },
    { role: 'assistant', content: t.assistant },
  ]);
  const now = `${noteBefore(turns.length)}Esquema actual:\n${toCommands(schema) || '(vacío)'}\n\nPedido del usuario:\n${text}`;
  return { system: RULES, messages: [...past, { role: 'user', content: now }] };
}
