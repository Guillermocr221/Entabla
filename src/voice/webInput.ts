import type { Lang } from '../i18n';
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

const DEFAULT_COUNTRY: Record<Lang, string> = { es: 'es-ES', en: 'en-US' };

/**
 * Elige la variante del idioma que se le pide al servicio. Edge rechaza `es` y `es-419`, que son
 * justo lo que declaran muchos navegadores en Latinoamérica: necesita un país.
 */
export function dictationLanguage(languages: readonly string[], lang: Lang): string {
  for (const language of languages) {
    const [base, country] = language.toLowerCase().split('-');
    if (base !== lang || !country) continue;
    if (/^[a-z]{2}$/.test(country)) return language;
    if (country === '419') return 'es-MX';
  }
  return DEFAULT_COUNTRY[lang];
}

/** Brave trae la API de dictado, pero no la conecta con ningún servicio: siempre falla. */
export const isBrave = () => 'brave' in navigator;

/** `null` si el navegador no ofrece dictado. */
export function createWebSpeechInput(language: () => Lang): SpeechInput | null {
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  const Recognition = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  if (!Recognition || isBrave()) return null;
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
      recognition.lang = dictationLanguage(navigator.languages, language());
      recognition.continuous = continuous;
      recognition.interimResults = true;
      recognition.onstart = onOpen;
      recognition.onresult = ({ results }) => {
        onText(Array.from(results, (r) => r[0]?.transcript.trim() ?? ''));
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
