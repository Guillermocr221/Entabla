import { create } from 'zustand';
import { createVoice, type VoiceState } from '../voice/controller';
import { createVolumeMeter } from '../voice/meter';
import { createWebSpeechInput } from '../voice/webInput';
import { createWebSpeechOutput } from '../voice/webOutput';
import { useApp } from './index';
import { sendDraft, useSettings } from './settings';

const NAME = 'entabla:voz';

interface Preferences {
  /** Leer las respuestas en voz alta. */
  readonly replies: boolean;
  readonly handsFree: boolean;
  /** Ya leyó que el navegador puede enviar el audio a su propio servicio. */
  readonly informed: boolean;
}

interface VoiceStore extends VoiceState, Preferences {
  readonly canDictate: boolean;
  /** `no-voice`: el equipo no tiene ninguna voz en español. */
  readonly output: 'ready' | 'no-voice' | 'unsupported';
  readonly askingConsent: boolean;

  toggleMic(): void;
  /** Respuesta al aviso previo al primer uso del micrófono. */
  answerConsent(accepted: boolean): void;
  setReplies(on: boolean): void;
  setHandsFree(on: boolean): void;
}

const input = createWebSpeechInput();
const output = createWebSpeechOutput();
const outputState = () => (!output ? 'unsupported' : output.hasVoice() ? 'ready' : 'no-voice');

function loadPreferences(): Preferences {
  let saved: Partial<Record<keyof Preferences, unknown>> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(NAME) ?? 'null');
  } catch {
    // Sin almacenamiento o con datos dañados se usan los valores iniciales.
  }
  return { replies: saved?.replies !== false, handsFree: saved?.handsFree === true, informed: saved?.informed === true };
}

export const useVoice = create<VoiceStore>()((set, get) => {
  const prefer = (change: Partial<Preferences>) => {
    set(change);
    const { replies, handsFree, informed } = get();
    try {
      localStorage.setItem(NAME, JSON.stringify({ replies, handsFree, informed }));
    } catch {
      // La preferencia dura hasta recargar.
    }
  };
  return {
    dictation: 'off',
    speaking: false,
    notice: null,
    ...loadPreferences(),
    canDictate: input !== null,
    output: outputState(),
    askingConsent: false,

    toggleMic() {
      if (!input || useApp.getState().busy) return;
      // Sin clave no habría a quién enviarle lo dictado.
      if (!useSettings.getState().hasKey) useSettings.getState().setOpen(true);
      else if (!get().informed) set({ askingConsent: true });
      else voice.toggle();
    },
    answerConsent(accepted) {
      set({ askingConsent: false });
      if (!accepted) return;
      prefer({ informed: true });
      voice.toggle();
    },
    setReplies(replies) {
      prefer({ replies });
      if (!replies) voice.silence();
    },
    setHandsFree: (handsFree) => prefer({ handsFree }),
  };
});

export const voice = createVoice({
  input,
  output,
  meter: createVolumeMeter(),
  onState: (state) => useVoice.setState(state),
  getDraft: () => useApp.getState().draft,
  setDraft: (draft) => useApp.getState().setDraft(draft),
  send: sendDraft,
  isBusy: () => useApp.getState().busy,
  mayListenAgain: () => {
    const { handsFree, informed } = useVoice.getState();
    const { hasKey, open } = useSettings.getState();
    return handsFree && informed && hasKey && !open && useApp.getState().demo === null && document.visibilityState === 'visible';
  },
});

/** Une la voz con la conversación: lee lo que dice Claude y escucha de nuevo en manos libres. */
export function startVoice(): void {
  output?.onVoices(() => useVoice.setState({ output: outputState() }));
  useApp.subscribe((s, before) => {
    if (s.busy && !before.busy) voice.turnStarted();
    if (s.lastSpeech && s.lastSpeech !== before.lastSpeech && useVoice.getState().replies) voice.speak(s.lastSpeech.text);
    // Al salir de la demostración, su voz no debe seguir.
    if (s.demo === null && before.demo !== null) voice.silence();
    if (!s.busy && before.busy) {
      const last = s.messages.at(-1)?.kind;
      if (last === 'stopped') voice.silence();
      voice.turnEnded(last !== 'stopped' && last !== 'error');
    }
  });
}
