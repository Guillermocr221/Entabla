import type { DictationError, SpeechInput } from './types';

/** Lo que se usa de la Web Speech API; TypeScript no incluye su constructor. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { readonly results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((event: { readonly error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionClass = new () => Recognition;

/** `null` si el navegador no ofrece dictado. */
export function createWebSpeechInput(): SpeechInput | null {
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  const Recognition = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  if (!Recognition) return null;
  // En Android el modo continuo repite frases ya reconocidas.
  const continuous = !/Android/i.test(navigator.userAgent);

  return {
    start({ onOpen, onText, onEnd }) {
      const recognition = new Recognition();
      let error: DictationError | null = null;
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        onEnd(error);
      };
      recognition.lang = navigator.languages.find((l) => /^es\b/i.test(l)) ?? 'es-ES';
      recognition.continuous = continuous;
      recognition.interimResults = true;
      recognition.onstart = onOpen;
      recognition.onresult = ({ results }) => {
        const parts = Array.from(results, (r) => r[0]?.transcript.trim() ?? '');
        onText(parts.filter(Boolean).join(' '));
      };
      recognition.onerror = (e) => (error = errorOf(e.error));
      recognition.onend = end;
      try {
        recognition.start();
      } catch {
        error = 'unknown';
        queueMicrotask(end);
      }
      return { stop: () => recognition.stop(), abort: () => recognition.abort() };
    },
  };
}

function errorOf(code: string): DictationError | null {
  switch (code) {
    // El silencio y la cancelación son finales normales.
    case 'no-speech':
    case 'aborted':
      return null;
    case 'not-allowed':
      return 'not-allowed';
    case 'audio-capture':
      return 'no-microphone';
    case 'network':
    case 'service-not-allowed':
    case 'language-not-supported':
      return 'service';
    default:
      return 'unknown';
  }
}
