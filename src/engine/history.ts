/** Deshacer y rehacer. Cada entrada es el estado previo a un paso; un turno completo es un paso. */
export interface History<T> {
  readonly past: readonly T[];
  readonly future: readonly T[];
}

export const MAX_STEPS = 60;

export const emptyHistory = <T>(): History<T> => ({ past: [], future: [] });

export const record = <T>(history: History<T>, before: T): History<T> => ({
  past: [...history.past, before].slice(-MAX_STEPS),
  future: [],
});

export interface Step<T> {
  readonly history: History<T>;
  readonly state: T;
}

export function undo<T>({ past, future }: History<T>, current: T): Step<T> | null {
  if (past.length === 0) return null;
  return { history: { past: past.slice(0, -1), future: [...future, current] }, state: past[past.length - 1] as T };
}

export function redo<T>({ past, future }: History<T>, current: T): Step<T> | null {
  if (future.length === 0) return null;
  return { history: { past: [...past, current], future: future.slice(0, -1) }, state: future[future.length - 1] as T };
}
