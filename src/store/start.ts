import { useApp } from './index';
import { startProjects } from './projects';
import { useSettings } from './settings';
import { startVoice } from './voice';

/** Recupera el último proyecto o, si no hay ninguno ni clave, abre la demostración. */
export async function startApp(): Promise<void> {
  const nothing = await startProjects();
  startVoice();
  if (nothing && !useSettings.getState().hasKey) void useApp.getState().playDemo();
}
