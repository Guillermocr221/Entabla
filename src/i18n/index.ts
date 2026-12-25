import { create } from 'zustand';
import { en } from './en';
import { es, type Messages } from './es';

/** Para sumar un idioma: crea su archivo de textos y agrégalo aquí. TypeScript señala lo que falte. */
export const LANGUAGES = {
  es: { name: 'Español', messages: es },
  en: { name: 'English', messages: en },
} as const satisfies Record<string, { readonly name: string; readonly messages: Messages }>;

export type Lang = keyof typeof LANGUAGES;

const NAME = 'entabla:idioma';

export const isLang = (value: unknown): value is Lang => typeof value === 'string' && Object.hasOwn(LANGUAGES, value);

/** El primer idioma del navegador que la app conoce. Si no conoce ninguno, inglés. */
export function preferredLanguage(languages: readonly string[]): Lang {
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0];
    if (isLang(base)) return base;
  }
  return 'en';
}

function initialLanguage(): Lang {
  try {
    const saved = localStorage.getItem(NAME);
    if (isLang(saved)) return saved;
  } catch {
    // Sin almacenamiento se usa el idioma del navegador.
  }
  return preferredLanguage(globalThis.navigator?.languages ?? []);
}

export const useLanguage = create<{ readonly lang: Lang }>()(() => ({ lang: initialLanguage() }));

export const currentLanguage = (): Lang => useLanguage.getState().lang;

/** Los textos en el idioma actual. El componente se vuelve a dibujar si cambia. */
export const useT = (): Messages => LANGUAGES[useLanguage((s) => s.lang)].messages;

export function saveLanguage(lang: Lang): void {
  useLanguage.setState({ lang });
  try {
    localStorage.setItem(NAME, lang);
  } catch {
    // La elección dura hasta recargar.
  }
}
