import { useApp } from './index';
import { loadProject, saveProject } from './project';
import { useSettings } from './settings';
import { startVoice } from './voice';

/** Recupera el proyecto guardado o, si no hay nada ni clave, abre la demostración. */
export function startApp(): void {
  const project = loadProject();
  if (project) useApp.getState().open(project);
  const empty = !project || (project.schema.tables.length === 0 && project.messages.length === 0);

  useApp.subscribe((s, before) => {
    // La demostración no es un proyecto de la persona: no se guarda.
    if (s.demo !== null) return;
    const changed =
      s.schema !== before.schema ||
      s.pins !== before.pins ||
      s.turns !== before.turns ||
      s.messages !== before.messages ||
      s.draft !== before.draft;
    if (!changed) return;
    const messages = s.messages.flatMap((m) => (m.kind === 'error' || m.kind === 'stopped' ? [] : [m]));
    saveProject({ ...s, messages });
  });

  startVoice();
  if (empty && !useSettings.getState().hasKey) void useApp.getState().playDemo();
}
