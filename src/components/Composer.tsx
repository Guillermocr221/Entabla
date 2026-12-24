import type { FormEvent, KeyboardEvent } from 'react';
import { t } from '../i18n';
import { useApp } from '../store';
import { sendDraft } from '../store/settings';
import { useVoice, voice } from '../store/voice';

export function Composer() {
  const draft = useApp((s) => s.draft);
  // Escribir durante la demostración no espera a que termine: Enviar abre la pantalla de la clave.
  const canStop = useApp((s) => s.busy && !(s.demo !== null && s.draft.trim()));
  const busy = useApp((s) => s.busy);
  const canDictate = useVoice((s) => s.canDictate);
  const listening = useVoice((s) => s.dictation !== 'off');
  const { setDraft, stop } = useApp.getState();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canStop) stop();
    else if (listening) voice.finish();
    else if (draft.trim()) sendDraft(draft);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    // Con Claude respondiendo, Enter no debe detenerlo por accidente.
    if (!canStop) e.currentTarget.form?.requestSubmit();
  };

  return (
    <form onSubmit={submit} className="flex shrink-0 items-end gap-2 max-wide:col-span-2">
      <textarea
        aria-label={t.message}
        placeholder={canDictate ? t.messagePlaceholder : t.messagePlaceholderTyped}
        value={draft}
        onChange={(e) => {
          // Escribir manda: el dictado no debe pisar lo que se corrige a mano.
          voice.cancel();
          setDraft(e.target.value);
        }}
        onKeyDown={onKeyDown}
        className="h-15 min-w-0 flex-1 resize-none rounded-xl border border-[#3a8273] bg-canvas px-3 py-2 text-base leading-tight placeholder:text-muted"
      />
      {canDictate && (
        <button
          type="button"
          aria-label={listening ? t.voice.finish : t.voice.talk}
          aria-pressed={listening}
          disabled={busy}
          onClick={() => useVoice.getState().toggleMic()}
          className={`grid h-15 w-15 shrink-0 place-items-center rounded-[14px] bg-coral text-ink enabled:hover:bg-[#ff8a77] disabled:opacity-40 ${
            listening ? 'outline-4 outline-coral/40' : ''
          }`}
        >
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
          </svg>
        </button>
      )}
      <button type="submit" className="h-15 w-20 rounded-[14px] bg-accent font-semibold text-ink hover:bg-white">
        {canStop ? t.stop : t.send}
      </button>
    </form>
  );
}
