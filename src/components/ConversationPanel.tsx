import { type ReactNode, useEffect, useRef } from 'react';
import { t } from '../i18n';
import { useApp } from '../store';

/** Muestra lo que dice cada turno. La entrada de texto y la nube llegan en la fase 2. */
export function ConversationPanel({ children }: { children?: ReactNode }) {
  const messages = useApp((s) => s.messages);
  const busy = useApp((s) => s.busy);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages]);

  return (
    <aside aria-label={t.conversation} className="flex min-h-0 flex-col gap-3 bg-panel p-4 [grid-area:side] max-wide:py-3">
      <p role="status" className="font-title text-[21px] leading-tight font-semibold text-accent">
        {busy ? t.statusDrawing : t.statusIdle}
      </p>
      <div ref={log} aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto text-[15px] max-wide:max-h-[16vh]">
        {messages.length === 0 && <p className="text-muted">{t.emptyConversation}</p>}
        {messages.map((m) => (
          <p key={m.id} data-kind={m.kind} className={`wrap-anywhere ${m.kind === 'ask' ? 'font-medium text-accent' : ''}`}>
            {m.text}
          </p>
        ))}
      </div>
      {children}
    </aside>
  );
}
