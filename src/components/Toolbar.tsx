import { t } from '../i18n';
import { useApp } from '../store';
import { useSettings } from '../store/settings';

const BUTTON = 'min-h-11 rounded-[10px] px-2.5 text-[15px] enabled:hover:bg-white/10 disabled:opacity-40 wide:px-3';

export function Toolbar({ exportOpen, onToggleExport }: { exportOpen: boolean; onToggleExport: () => void }) {
  const busy = useApp((s) => s.busy);
  const canUndo = useApp((s) => s.history.past.length > 0);
  const canRedo = useApp((s) => s.history.future.length > 0);
  const empty = useApp((s) => s.schema.tables.length === 0);
  const { undo, redo, clear } = useApp.getState();

  return (
    <header className="flex flex-wrap items-center gap-1 bg-panel px-4 py-1.5 [grid-area:head]">
      <h1 className="mr-auto py-1 font-title text-[19px] leading-tight font-bold max-wide:w-[calc(100%-6rem)]">
        {t.appName} <span className="ml-1 font-sans text-sm font-normal text-muted">{t.tagline}</span>
      </h1>
      <button type="button" className={BUTTON} onClick={() => useSettings.getState().setOpen(true)}>
        {t.settings}
      </button>
      <button type="button" className={BUTTON} disabled={busy || !canUndo} onClick={undo}>
        {t.undo}
      </button>
      <button type="button" className={BUTTON} disabled={busy || !canRedo} onClick={redo}>
        {t.redo}
      </button>
      <button type="button" className={BUTTON} disabled={busy || empty} onClick={clear}>
        {t.blank}
      </button>
      <button
        type="button"
        aria-expanded={exportOpen}
        onClick={onToggleExport}
        className="ml-1.5 min-h-11 rounded-[10px] bg-accent px-3 text-[15px] font-semibold text-ink hover:bg-white"
      >
        {t.viewSql}
      </button>
    </header>
  );
}
