import { describe, expect, it, vi } from 'vitest';
import { createAnthropicProvider } from '../../src/ai/anthropic';
import { ModelError, type ModelChunk } from '../../src/ai/provider';
import { sse } from '../sse';

const KEY = 'sk-ant-api03-falsa-para-pruebas';
type Fetch = typeof fetch;

const reply = (body: string) =>
  vi.fn<Fetch>(() => Promise.resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } })));
const failure = (status: number, type: string, error_code?: string) =>
  vi.fn<Fetch>(() =>
    Promise.resolve(
      Response.json({ type: 'error', error: { type, message: `detalle ${KEY}`, ...(error_code && { details: { error_code } }) } }, { status }),
    ),
  );

async function ask(fetch: Fetch, signal = new AbortController().signal) {
  const chunks: ModelChunk[] = [];
  let error: unknown = null;
  try {
    const provider = createAnthropicProvider({ apiKey: KEY, model: 'claude-sonnet-5-6', fetch });
    for await (const c of provider.stream({ system: 'reglas', messages: [{ role: 'user', content: 'hola' }], signal })) chunks.push(c);
  } catch (e) {
    error = e;
  }
  const text = chunks.map((c) => (c.kind === 'text' ? c.text : '')).join('');
  return { text, chunks, error };
}

describe('proveedor de Claude', () => {
  it('pide en streaming, con las reglas en caché, y entrega texto y tokens', async () => {
    const fetch = reply(sse('SAY hola\nTABLE a'));
    const { text, chunks, error } = await ask(fetch);
    expect(error).toBeNull();
    expect(text).toBe('SAY hola\nTABLE a');
    expect(chunks.at(-1)).toEqual({ kind: 'usage', usage: { input: 1200, output: 42 } });

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://api.anthropic.com/v1/messages');
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${KEY}`);
    expect(String(init?.body)).not.toContain(KEY);
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'claude-sonnet-5-6',
      max_tokens: 16000,
      stream: true,
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: 'reglas', cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: 'hola' }],
    });
  });

  it.each([
    [401, 'authentication_error', undefined, 'invalid-key'],
    [402, 'billing_error', undefined, 'no-credit'],
    [403, 'permission_error', undefined, 'forbidden'],
    [404, 'not_found_error', undefined, 'forbidden'],
    [400, 'invalid_request_error', undefined, 'rejected'],
    [429, 'rate_limit_error', undefined, 'rate-limit'],
    [429, 'rate_limit_error', 'enforced_spend_limit_reached', 'spend-limit'],
    [500, 'api_error', undefined, 'overloaded'],
    [529, 'overloaded_error', undefined, 'overloaded'],
  ])('%i %s %s → %s', async (status, type, errorCode, code) => {
    const fetch = failure(status, type, errorCode);
    const { error } = await ask(fetch);
    expect(error).toBeInstanceOf(ModelError);
    expect((error as ModelError).code).toBe(code);
    // Ni el mensaje ni la causa del error original salen del proveedor.
    expect(`${(error as Error).stack}${JSON.stringify(error)}${String((error as Error).cause)}`).not.toContain(KEY);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each([
    ['sin red', () => Promise.reject(new TypeError('Failed to fetch')), 'network'],
    ['conexión caída a mitad', reply(sse('TABLE a', null)), 'network'],
    ['límite de longitud', reply(sse('TABLE a', 'max_tokens')), 'cut-off'],
    ['rechazo', reply(sse('', 'refusal')), 'refused'],
    ['error dentro del stream', reply(`${sse('TABLE a', null)}event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"x"}}\n\n`), 'overloaded'],
  ] as [string, Fetch, string][])('%s → %s', async (_, fetch, code) => {
    expect((await ask(fetch)).error).toMatchObject({ code });
  });

  it('cancelar corta la llamada de red y no es un error', async () => {
    const abort = new AbortController();
    let network: AbortSignal | null | undefined;
    const fetch = vi.fn<Fetch>((_, init) => {
      network = init?.signal;
      const body = new ReadableStream({
        start: (c) => c.enqueue(new TextEncoder().encode(sse('TABLE a', null))),
      });
      setTimeout(() => abort.abort(), 20);
      return Promise.resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
    });
    const { text, error } = await ask(fetch, abort.signal);
    expect(text).toBe('TABLE a');
    expect(error).toBeNull();
    expect(network?.aborted).toBe(true);
  });
});
