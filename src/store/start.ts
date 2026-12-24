import { useApp } from './index';
import { startLanguage } from './language';
import { startProjects } from './projects';
import { useSettings } from './settings';
import { startVoice } from './voice';

/** Recupera el último proyecto o, si no hay ninguno ni clave, abre la demostración. */
export async function startApp(): Promise<void> {
  startLanguage();
  const nothing = await startProjects();
  startVoice();
  if (nothing && !useSettings.getState().hasKey) void useApp.getState().playDemo();
}
