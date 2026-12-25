import { useEffect, useId, useRef } from 'react';
import { useT } from '../i18n';
import { useVoice } from '../store/voice';

/** Aviso previo al primer uso: el navegador puede enviar el audio a su propio servicio. */
export function MicConsent() {
  const t = useT();
  const open = useVoice((s) => s.askingConsent);
  const { answerConsent } = useVoice.getState();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onCancel={() => answerConsent(false)}
      className="m-auto w-[min(440px,calc(100%-2rem))] rounded-2xl bg-white text-ink shadow-2xl backdrop:bg-[#00201bb3]"
    >
      <div className="flex flex-col gap-4 p-6 max-wide:p-5">
        <h2 id={title} className="font-title text-[21px] font-bold">
          {t.voice.consentTitle}
        </h2>
        <p>{t.voice.consentText}</p>
        <p>{t.voice.consentOpen}</p>
        <p>{t.voice.consentLocal}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => answerConsent(false)} className="min-h-11 rounded-[10px] px-4 hover:bg-canvas/10 focus-visible:outline-key">
            {t.voice.consentNo}
          </button>
          <button
            type="button"
            onClick={() => answerConsent(true)}
            className="min-h-11 rounded-[10px] bg-canvas px-4 font-semibold text-white hover:bg-key focus-visible:outline-key"
          >
            {t.voice.consentYes}
          </button>
        </div>
      </div>
    </dialog>
  );
}
