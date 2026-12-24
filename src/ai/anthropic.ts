import Anthropic from '@anthropic-ai/sdk';
import { MODELS, type ModelId } from './models';
import { ModelError, type ModelErrorCode, type ModelProvider } from './provider';

/** Incluye el razonamiento, que se descuenta del mismo límite. */
const MAX_TOKENS = 16_000;

interface Options {
  readonly apiKey: string;
  readonly model: ModelId;
  /** Solo para pruebas: responde sin salir a la red. */
  readonly fetch?: typeof fetch;
}

/** Llama a la API de Claude directamente desde el navegador, con la clave de cada persona. */
export function createAnthropicProvider({ apiKey, model, fetch }: Options): ModelProvider {
  return {
    async *stream({ system, messages, signal }) {
      let stop: Anthropic.StopReason | null = null;
      try {
        const client = new Anthropic({
          apiKey,
          baseURL: 'https://api.anthropic.com',
          // Aceptable solo porque la clave es de quien usa la app.
          dangerouslyAllowBrowser: true,
          // Sin reintentos ocultos: la persona ve el error enseguida y decide si vuelve a enviar.
          maxRetries: 0,
          timeout: 60_000,
          streamIdleTimeout: 120_000,
          logLevel: 'off',
          ...(fetch && { fetch }),
        });
        const events = await client.messages.create(
          {
            model,
            max_tokens: MAX_TOKENS,
            stream: true,
            output_config: { effort: MODELS.find((m) => m.id === model)?.effort ?? 'low' },
            system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
            messages: messages.map(({ role, content }) => ({ role, content })),
          },
          { signal },
        );
        let input = 0;
        for await (const event of events) {
          if (event.type === 'message_start') {
            const u = event.message.usage;
            input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
            yield { kind: 'usage', usage: { input, output: u.output_tokens } };
          } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            yield { kind: 'text', text: event.delta.text };
          } else if (event.type === 'message_delta') {
            stop = event.delta.stop_reason;
            yield { kind: 'usage', usage: { input, output: event.usage.output_tokens } };
          }
        }
      } catch (error) {
        if (signal.aborted) return;
        throw new ModelError(codeOf(error));
      }
      if (signal.aborted) return;
      // Sin motivo de cierre, la conexión se perdió a mitad de la respuesta.
      if (stop === null) throw new ModelError('network');
      if (stop === 'refusal') throw new ModelError('refused');
      if (stop !== 'end_turn') throw new ModelError('cut-off');
    },
  };
}

function codeOf(error: unknown): ModelErrorCode {
  if (error instanceof Anthropic.APIConnectionError) return 'network';
  // Dentro de un stream ya empezado no llega `status`: decide el tipo.
  if (error instanceof Anthropic.APIError) {
    if (error.status === 401 || error.type === 'authentication_error') return 'invalid-key';
    if (error.status === 402 || error.type === 'billing_error') return 'no-credit';
    if (error.status === 403 || error.status === 404 || error.type === 'permission_error') return 'forbidden';
    if (error.status === 429 || error.type === 'rate_limit_error') {
      return error.errorCode?.endsWith('spend_limit_reached') ? 'spend-limit' : 'rate-limit';
    }
    if ((error.status ?? 0) >= 500 || error.type === 'overloaded_error' || error.type === 'api_error') return 'overloaded';
    if (error.status === 400 || error.type === 'invalid_request_error') return 'rejected';
    return 'unknown';
  }
  // Una conexión que cae a mitad del stream llega como error del navegador o del SDK.
  if (error instanceof TypeError || error instanceof Anthropic.AnthropicError) return 'network';
  return 'unknown';
}
