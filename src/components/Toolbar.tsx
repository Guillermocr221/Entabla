import { useT } from '../i18n';
import { useApp } from '../store';
import { titleOf } from '../store/project';
import { useProjects } from '../store/projects';
import { useSettings } from '../store/settings';

const BUTTON = 'min-h-11 rounded-[10px] px-2.5 text-[15px] enabled:hover:bg-white/10 disabled:opacity-40 wide:px-3';

export function Toolbar({ exportOpen, onToggleExport }: { exportOpen: boolean; onToggleExport: () => void }) {
  const t = useT();
  const busy = useApp((s) => s.busy);
  const canUndo = useApp((s) => s.history.past.length > 0);
  const canRedo = useApp((s) => s.history.future.length > 0);
  const empty = useApp((s) => s.schema.tables.length === 0);
  const demo = useApp((s) => s.demo !== null);
  const title = useApp(titleOf);
  const { undo, redo, clear } = useApp.getState();

  return (
    <header className="flex flex-wrap items-center gap-1 bg-panel px-4 py-1.5 [grid-area:head]">
      <h1 className="py-1 font-title text-[19px] leading-tight font-bold">
        {t.appName} <span className="ml-1 font-sans text-sm font-normal text-muted max-wide:sr-only">{t.tagline}</span>
      </h1>
      <div className="mr-auto flex min-w-0 max-wide:w-[calc(100%-10.5rem)] wide:ml-3 wide:max-w-[340px]">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`${t.projects.title}: ${demo ? t.projects.demo : title || t.projects.untitled}`}
          onClick={() => useProjects.getState().setDialog(true)}
          className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-[10px] px-2.5 text-[15px] hover:bg-white/10"
        >
          <span className="truncate">{demo ? t.projects.title : title || t.projects.untitled}</span>
          <svg aria-hidden="true" className="shrink-0" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
          </svg>
        </button>
      </div>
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
