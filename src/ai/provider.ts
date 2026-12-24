/** Contrato que cumple cualquier proveedor de modelos. Para sumar otro basta con implementar `stream`. */

export interface ChatMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface ModelRequest {
  readonly system: string;
  readonly messages: readonly ChatMessage[];
  /** Al cancelarse, el proveedor corta también la llamada de red. */
  readonly signal: AbortSignal;
}

export interface Usage {
  readonly input: number;
  readonly output: number;
}

export type ModelChunk =
  | { readonly kind: 'text'; readonly text: string }
  /** Tokens del turno hasta ahora. Cada aviso reemplaza al anterior. */
  | { readonly kind: 'usage'; readonly usage: Usage };

export interface ModelProvider {
  /** Entrega el texto a medida que llega. Si algo falla, lanza `ModelError`. */
  stream(request: ModelRequest): AsyncIterable<ModelChunk>;
}

export type ModelErrorCode =
  | 'invalid-key'
  | 'forbidden'
  | 'no-credit'
  | 'rate-limit'
  | 'spend-limit'
  | 'rejected'
  | 'overloaded'
  | 'network'
  | 'cut-off'
  | 'refused'
  | 'unreadable'
  | 'unknown';

/** Solo lleva un código: el error original puede incluir datos del pedido y nunca sale del proveedor. */
export class ModelError extends Error {
  constructor(readonly code: ModelErrorCode) {
    super(code);
    this.name = 'ModelError';
  }
}
