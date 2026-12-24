import { useCallback, useEffect, useState } from 'react';
import { ConversationPanel } from './components/ConversationPanel';
import { Diagram } from './components/diagram/Diagram';
import { ExportPanel } from './components/ExportPanel';
import { SettingsDialog } from './components/SettingsDialog';
import { Toolbar } from './components/Toolbar';
import { DevPanel } from './dev/DevPanel';
import { useApp } from './store';

export function App() {
  const [exportOpen, setExportOpen] = useState(false);
  const closeExport = useCallback(() => setExportOpen(false), []);
  useShortcuts(closeExport);

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] [grid-template-areas:'head'_'stage'_'side'] wide:grid-cols-[350px_minmax(0,1fr)] wide:grid-rows-[auto_minmax(0,1fr)] wide:[grid-template-areas:'head_head'_'side_stage']">
      <Toolbar exportOpen={exportOpen} onToggleExport={() => setExportOpen((open) => !open)} />
      <ConversationPanel>{import.meta.env.DEV && <DevPanel />}</ConversationPanel>
      <div className="relative grid min-h-0 min-w-0 overflow-hidden [grid-area:stage] [grid-template-areas:'stage']">
        <Diagram />
        {exportOpen && <ExportPanel onClose={closeExport} />}
      </div>
      <SettingsDialog />
    </div>
  );
}

function useShortcuts(closeExport: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeExport();
      // Dentro de un campo, Ctrl+Z deshace el texto.
      if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const { undo, redo } = useApp.getState();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeExport]);
}
