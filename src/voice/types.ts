/** Contratos de la voz. Otro servicio, o un modelo local, solo tiene que cumplirlos. */

export type DictationError = 'not-allowed' | 'no-microphone' | 'service' | 'unknown';

export interface DictationHandlers {
  /** El micrófono ya está escuchando. */
  onOpen(): void;
  /** Todas las frases reconocidas en esta sesión, en orden. La última puede ser provisional. */
  onText(phrases: readonly string[]): void;
  /** Se llama una sola vez, haya terminado por petición, por silencio o por error. */
  onEnd(error: DictationError | null): void;
}

export interface DictationSession {
  /** Deja de escuchar y entrega lo que falte antes de `onEnd`. */
  stop(): void;
  /** Deja de escuchar y descarta lo pendiente. */
  abort(): void;
}

export interface SpeechInput {
  start(handlers: DictationHandlers): DictationSession;
}

export interface SpeechOutput {
  /** Lee el texto después de lo que ya esté en cola. */
  speak(text: string): void;
  /** Calla enseguida y vacía la cola. */
  cancel(): void;
  /** Avisa cuando empieza y cuando termina toda la cola. */
  onChange(listener: (speaking: boolean) => void): void;
}

export interface VolumeMeter {
  start(): void;
  stop(): void;
  /** Volumen de 0 a 1, o `null` si no se está midiendo. */
  level(): number | null;
}
