import { currentLanguage, type Lang, saveLanguage } from '../i18n';
import { useApp } from './index';
import { refreshVoice, voice } from './voice';

/** Para que el lector de pantalla y el traductor del navegador sepan en qué idioma está la página. */
const mark = () => (document.documentElement.lang = currentLanguage());

export const startLanguage = mark;

export function setLanguage(lang: Lang): void {
  if (lang === currentLanguage()) return;
  voice.silence();
  saveLanguage(lang);
  mark();
  refreshVoice();
  // Lo grabado también tiene su idioma: la demostración empieza de nuevo en el elegido.
  if (useApp.getState().demo !== null) {
    void useApp
      .getState()
      .leaveDemo()
      .then(() => useApp.getState().playDemo());
  }
}
