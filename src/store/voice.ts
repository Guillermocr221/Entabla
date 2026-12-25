import { create } from 'zustand';
import { currentLanguage } from '../i18n';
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
  /** Ya leyó que el micrófono queda abierto y que el navegador puede enviar el audio a su propio servicio. */
  readonly openMic: boolean;
}

interface VoiceStore extends VoiceState, Preferences {
  readonly canDictate: boolean;
  /** `no-voice`: el equipo no tiene ninguna voz en el idioma elegido. */
  readonly output: 'ready' | 'no-voice' | 'unsupported';
  readonly askingConsent: boolean;

  toggleMic(): void;
  /** Respuesta al aviso previo al primer uso del micrófono. */
  answerConsent(accepted: boolean): void;
  setReplies(on: boolean): void;
}

const input = createWebSpeechInput(currentLanguage);
const output = createWebSpeechOutput(currentLanguage);
const outputState = () => (!output ? 'unsupported' : output.hasVoice() ? 'ready' : 'no-voice');

function loadPreferences(): Preferences {
  let saved: Partial<Record<keyof Preferences, unknown>> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(NAME) ?? 'null');
  } catch {
    // Sin almacenamiento o con datos dañados se usan los valores iniciales.
  }
  return { replies: saved?.replies !== false, openMic: saved?.openMic === true };
}

export const useVoice = create<VoiceStore>()((set, get) => {
  const prefer = (change: Partial<Preferences>) => {
    set(change);
    const { replies, openMic } = get();
    try {
      localStorage.setItem(NAME, JSON.stringify({ replies, openMic }));
    } catch {
      // La preferencia dura hasta recargar.
    }
  };
  return {
    dictation: 'off',
    hearing: false,
    speaking: false,
    notice: null,
    ...loadPreferences(),
    canDictate: input !== null,
    output: outputState(),
    askingConsent: false,

    toggleMic() {
      if (!input) return;
      if (get().dictation !== 'off') voice.toggle();
      // Sin clave no habría a quién enviarle lo dictado.
      else if (!useSettings.getState().hasKey) useSettings.getState().setOpen(true);
      else if (!get().openMic) set({ askingConsent: true });
      else voice.toggle();
    },
    answerConsent(accepted) {
      set({ askingConsent: false });
      if (!accepted) return;
      prefer({ openMic: true });
      voice.toggle();
    },
    setReplies(replies) {
      prefer({ replies });
      if (!replies) voice.silence();
    },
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
});

/** Vuelve a mirar si hay una voz para el idioma actual. */
export const refreshVoice = (): void => useVoice.setState({ output: outputState() });

/** Une la voz con la conversación: lee lo que dice Claude y envía lo que se dijo mientras trabajaba. */
export function startVoice(): void {
  output?.onVoices(refreshVoice);
  // Lo que se hable en otra pestaña, o al poner la clave, no es para Claude.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') voice.cancel('hidden');
  });
  useSettings.subscribe((s, before) => {
    if (s.open && !before.open) voice.cancel();
  });
  useApp.subscribe((s, before) => {
    if (s.busy && !before.busy) voice.turnStarted();
    if (s.lastSpeech && s.lastSpeech !== before.lastSpeech && useVoice.getState().replies) voice.speak(s.lastSpeech.text);
    // Al salir de la demostración, su voz no debe seguir.
    if (s.demo === null && before.demo !== null) voice.silence();
    if (!s.busy && before.busy) {
      if (s.messages.at(-1)?.kind === 'stopped') voice.silence();
      // Después de que el turno termine de guardarse.
      setTimeout(() => voice.turnEnded());
    }
  });
}
