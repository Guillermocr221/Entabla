import { useCallback, useEffect, useState } from 'react';
import { ConversationPanel } from './components/ConversationPanel';
import { Diagram } from './components/diagram/Diagram';
import { ExportPanel } from './components/ExportPanel';
import { MicConsent } from './components/MicConsent';
import { ProjectNotice } from './components/ProjectNotice';
import { ProjectsDialog } from './components/ProjectsDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { Toolbar } from './components/Toolbar';
import { DevPanel } from './dev/DevPanel';
import { useApp } from './store';
import { useVoice, voice } from './store/voice';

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
        <ProjectNotice />
        {exportOpen && <ExportPanel onClose={closeExport} />}
      </div>
      <ProjectsDialog />
      <SettingsDialog />
      <MicConsent />
    </div>
  );
}

function useShortcuts(closeExport: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const { speaking, dictation } = useVoice.getState();
        // Primero calla la voz o cierra el micrófono; si no hay nada de eso, cierra el panel.
        if (speaking) voice.silence();
        else if (dictation !== 'off') voice.cancel();
        else closeExport();
      }
      // Dentro de un campo, Ctrl+Z deshace el texto.
      if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
      if (e.code === 'Space' && !e.repeat && !(e.target instanceof Element && e.target.closest('button, a, summary, pre, dialog'))) {
        e.preventDefault();
        useVoice.getState().toggleMic();
      }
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
