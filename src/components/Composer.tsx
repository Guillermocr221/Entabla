import type { FormEvent, KeyboardEvent } from 'react';
import { t } from '../i18n';
import { useApp } from '../store';
import { currentProvider, useSettings } from '../store/settings';

/** Envía el pedido o, si falta la clave, abre la pantalla para ponerla sin perder lo escrito. */
export function sendDraft(text: string): void {
  const provider = currentProvider();
  if (provider) void useApp.getState().send(text, provider);
  else {
    useApp.getState().setDraft(text);
    useSettings.getState().setOpen(true);
  }
}

export function Composer() {
  const draft = useApp((s) => s.draft);
  // Escribir durante la demostración no espera a que termine: Enviar abre la pantalla de la clave.
  const canStop = useApp((s) => s.busy && !(s.demo !== null && s.draft.trim()));
  const { setDraft, stop } = useApp.getState();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canStop) stop();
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
        placeholder={t.messagePlaceholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        className="h-15 min-w-0 flex-1 resize-none rounded-xl border border-[#3a8273] bg-canvas px-3 py-2 text-base leading-tight placeholder:text-muted"
      />
      <button type="submit" className="h-15 w-20 rounded-[14px] bg-accent font-semibold text-ink hover:bg-white">
        {canStop ? t.stop : t.send}
      </button>
    </form>
  );
}
