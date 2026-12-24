import { type ReactNode, useEffect, useRef } from 'react';
import { useT } from '../i18n';
import { type Message, useApp } from '../store';
import { sendDraft, useSettings } from '../store/settings';
import { useVoice } from '../store/voice';
import { ParticleCloud } from './cloud/ParticleCloud';
import { currentMode } from './cloud/mode';
import { Composer } from './Composer';
import { DemoPanel } from './DemoPanel';
import { VoiceBar } from './VoiceBar';

export function ConversationPanel({ children }: { children?: ReactNode }) {
  const t = useT();
  const messages = useApp((s) => s.messages);
  const phase = useApp((s) => s.phase);
  const busy = useApp((s) => s.busy);
  const dictation = useVoice((s) => s.dictation);
  const hearing = useVoice((s) => s.hearing);
  const speaking = useVoice((s) => s.speaking);
  const canDictate = useVoice((s) => s.canDictate);
  const demo = useApp((s) => s.demo);
  const empty = useApp((s) => s.schema.tables.length === 0);
  const log = useRef<HTMLDivElement>(null);
  const cloud = useRef<HTMLDivElement>(null);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages]);

  useEffect(() => {
    const element = log.current;
    if (!element) return;
    // Si lo de arriba crece y la lista encoge, lo último sigue a la vista, salvo que se esté leyendo más atrás.
    let height = element.clientHeight;
    const observer = new ResizeObserver(() => {
      if (element.scrollHeight - element.scrollTop - height < 8) element.scrollTop = element.scrollHeight;
      height = element.clientHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const mode = currentMode({ phase, dictation, hearing, speaking });
  const status = { listen: t.statusListening, speak: t.statusSpeaking, think: t.statusThinking, draw: t.statusDrawing, idle: t.statusIdle }[mode];
  const hint = {
    listen: dictation === 'opening' ? t.hintOpening : !hearing ? t.hintOpen : busy ? t.hintQueued : t.hintListening,
    speak: dictation === 'off' ? t.hintSpeaking : t.hintInterrupt,
    think: t.hintThinking,
    draw: t.hintDrawing,
    idle: empty ? t.hintEmpty : t.hintNext,
  }[mode];
  return (
    <aside
      aria-label={t.conversation}
      className="flex min-h-0 flex-col gap-3 bg-panel px-4 pb-4 [grid-area:side] max-wide:grid max-wide:grid-cols-[88px_minmax(0,1fr)] max-wide:gap-x-3 max-wide:gap-y-2 max-wide:pt-2 max-wide:pb-3"
    >
      <div ref={cloud} aria-hidden="true" className="min-h-28 shrink basis-[250px] max-wide:h-20 max-wide:min-h-0" />
      <div className="shrink-0 text-center max-wide:self-center max-wide:text-left">
        <p role="status" className="font-title text-[21px] leading-tight font-semibold text-accent">
          {status}
        </p>
        <p className="mt-1 text-sm text-muted">
          {mode === 'speak' && canDictate && dictation === 'off' ? (
            <>
              <span className="pointer-coarse:hidden">{hint}</span>
              <span className="hidden pointer-coarse:inline">{t.hintSpeakingTouch}</span>
            </>
          ) : (
            hint
          )}
          {canDictate && mode === 'idle' && <span className="block pointer-coarse:hidden max-wide:hidden">{t.voice.shortcut}</span>}
        </p>
      </div>
      <div
        ref={log}
        role="log"
        tabIndex={0}
        aria-label={t.conversation}
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto text-[15px] max-wide:col-span-2 max-wide:max-h-[18vh]"
      >
        {messages.length === 0 && demo === null && <Suggestions />}
        {messages.map((m) => (
          <Entry key={m.id} message={m} />
        ))}
      </div>
      {children}
      <DemoPanel />
      <Composer />
      <VoiceBar />
      <ParticleCloud home={cloud} />
    </aside>
  );
}

const STYLES: Record<Message['kind'], string> = {
  user: 'max-w-[90%] self-end rounded-[14px] rounded-br-sm bg-line px-3 py-2 whitespace-pre-wrap',
  say: 'max-w-[95%]',
  ask: 'max-w-[95%] font-medium text-accent',
  error: 'text-[#ffb3a6]',
  stopped: 'text-muted',
};

function Entry({ message: m }: { message: Message }) {
  const t = useT();
  const setOpen = useSettings((s) => s.setOpen);
  const toSettings = m.kind === 'error' && (m.code === 'invalid-key' || m.code === 'forbidden' || m.code === 'key-in-message');
  return (
    <p data-kind={m.kind} className={`wrap-anywhere ${STYLES[m.kind]}`}>
      {m.kind === 'error' ? t.errors[m.code] : m.kind === 'stopped' ? t.stopped : m.text}
      {toSettings && (
        <button type="button" onClick={() => setOpen(true)} className="mt-1.5 block min-h-11 rounded-[10px] border border-line px-3 text-white hover:bg-white/10">
          {t.settings}
        </button>
      )}
    </p>
  );
}

function Suggestions() {
  const t = useT();
  const busy = useApp((s) => s.busy);
  return t.suggestions.map((text) => (
    <button
      key={text}
      type="button"
      disabled={busy}
      onClick={() => sendDraft(text)}
      className="min-h-11 shrink-0 rounded-[10px] border border-line px-3 py-2 text-left leading-snug enabled:hover:bg-white/10"
    >
      {text}
    </button>
  ));
}
