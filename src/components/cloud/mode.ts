import type { AppState } from '../../store';
import type { VoiceState } from '../../voice/controller';
import type { CloudMode } from './cloud';

/** Reúne el turno y la voz en un solo estado. Mientras dibuja y habla a la vez, se ve el dibujo. */
export function currentMode({ phase, dictation, speaking }: Pick<AppState, 'phase'> & Pick<VoiceState, 'dictation' | 'speaking'>): CloudMode {
  if (dictation !== 'off') return 'listen';
  if (phase === 'draw') return 'draw';
  if (speaking) return 'speak';
  return phase;
}
