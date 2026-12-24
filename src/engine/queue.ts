import { interpret, parseSpeech, type Speech } from './interpreter';
import type { Change, Interpretation, Schema } from './types';

/** Pausa tras cada cambio, en milisegundos, para que se vea el dibujo. */
const PAUSES: Record<Change['kind'], number> = {
  'table-added': 320,
  'column-added': 85,
  'column-changed': 85,
  'ref-added': 260,
  'ref-removed': 200,
  'table-dropped': 240,
  'column-dropped': 240,
  'table-renamed': 200,
  'column-renamed': 200,
  cleared: 300,
  ignored: 0,
};

/** Con mucho texto pendiente, la cola se acelera para no quedarse atrás. */
const BACKLOG = 40;
const BACKLOG_SPEED = 0.45;

export const pauseFor = (changes: readonly Change[], pending: number): number =>
  Math.max(0, ...changes.map((c) => PAUSES[c.kind])) * (pending > BACKLOG ? BACKLOG_SPEED : 1);

export interface QueueOptions {
  getSchema(): Schema;
  onStep(step: Interpretation): void;
  onSpeech(speech: Speech): void;
  /** Reloj inyectable: las pruebas no esperan y `prefers-reduced-motion` tampoco. */
  sleep(ms: number): Promise<void>;
  log?(message: string, line: string): void;
}

export interface CommandQueue {
  push(...lines: string[]): void;
  /** No llegarán más líneas; termina de aplicar las pendientes. */
  close(): void;
  /** Descarta lo pendiente. Lo ya aplicado se queda. */
  cancel(): void;
  /** Se resuelve cuando la cola se cerró y se vació. */
  readonly done: Promise<void>;
}

/** Aplica los comandos de uno en uno, en orden y con pausas. */
export function createQueue(options: QueueOptions): CommandQueue {
  const { getSchema, onStep, onSpeech, sleep, log = (message, line) => console.warn(message, line) } = options;
  const pending: string[] = [];
  let closed = false;
  let wake: () => void = () => undefined;

  const run = async () => {
    for (;;) {
      const line = pending.shift();
      if (line === undefined) {
        if (closed) return;
        await new Promise<void>((resolve) => (wake = resolve));
        continue;
      }
      const speech = parseSpeech(line);
      if (speech) {
        if (speech.text) onSpeech(speech);
        continue;
      }
      const step = interpret(getSchema(), line);
      for (const c of step.changes) if (c.kind === 'ignored') log(`[entabla] línea ignorada (${c.reason}):`, c.line);
      onStep(step);
      const ms = pauseFor(step.changes, pending.length);
      if (ms > 0) await sleep(ms);
    }
  };

  // Arranca en una microtarea para que quien crea la cola pueda guardar antes la referencia.
  const done = Promise.resolve().then(run);

  return {
    push(...lines) {
      if (closed) return;
      pending.push(...lines);
      wake();
    },
    close() {
      closed = true;
      wake();
    },
    cancel() {
      closed = true;
      pending.length = 0;
      wake();
    },
    done,
  };
}
