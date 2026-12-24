/** Imita el stream de la API de Claude. Con `stop: null` la conexión termina sin cierre. */
export function sse(text: string, stop: string | null = 'end_turn'): string {
  const event = (data: { type: string }) => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;
  const message = {
    id: 'msg_prueba',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-6',
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000, output_tokens: 1 },
  };
  const delta = (part: string) => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } });
  return [
    event({ type: 'message_start', message } as { type: string }),
    event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } as { type: string }),
    ...(text.match(/[^]{1,11}/g) ?? []).map((part) => event(delta(part))),
    ...(stop === null
      ? []
      : [
          event({ type: 'content_block_stop', index: 0 } as { type: string }),
          event({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 42 } } as { type: string }),
          event({ type: 'message_stop' }),
        ]),
  ].join('');
}
