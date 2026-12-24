import type { ModelProvider } from './provider';

/** Entrega una respuesta grabada como si llegara por la red. No llama a ninguna API. */
export function recordedProvider(text: string, thinkMs = 0, sleep = wait): ModelProvider {
  return {
    async *stream({ signal }) {
      if (thinkMs > 0) await sleep(thinkMs, signal);
      if (!signal.aborted) yield { kind: 'text', text };
    },
  };
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });
