import type { AppState } from '../../store';
import type { VoiceState } from '../../voice/controller';
import type { CloudMode } from './cloud';

/**
 * Reúne el turno y la voz en un solo estado. Mientras dibuja y habla a la vez, se ve el dibujo.
 * El micrófono está abierto toda la conversación: solo manda cuando la persona habla o no pasa nada más.
 */
export function currentMode({ phase, dictation, hearing, speaking }: Pick<AppState, 'phase'> & Omit<VoiceState, 'notice'>): CloudMode {
  if (hearing || dictation === 'opening') return 'listen';
  if (phase === 'draw') return 'draw';
  if (speaking) return 'speak';
  if (phase === 'idle' && dictation !== 'off') return 'listen';
  return phase;
}
