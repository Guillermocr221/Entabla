/**
 * Modelos elegibles en Ajustes. En estos modelos el razonamiento se regula con `effort`:
 * bajo para que el dibujo empiece pronto, medio en el que se elige para diseños difíciles.
 */
export const MODELS = [
  { id: 'claude-sonnet-5-6', effort: 'low' },
  { id: 'claude-opus-5-6', effort: 'medium' },
  { id: 'claude-haiku-5-5', effort: 'low' },
] as const;

export type ModelId = (typeof MODELS)[number]['id'];

export const DEFAULT_MODEL: ModelId = 'claude-sonnet-5-6';

export const isModelId = (value: unknown): value is ModelId => MODELS.some((m) => m.id === value);
