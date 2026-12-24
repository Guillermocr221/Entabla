import { create } from 'zustand';
import { DEFAULT_MODEL, isModelId, type ModelId } from '../ai/models';
import { ModelError, type ModelProvider } from '../ai/provider';
import { useApp } from './index';
import { forgetKey, isRemembered, readKey, saveKey } from './key';

const MODEL = 'entabla:modelo';

interface SettingsState {
  readonly model: ModelId;
  /** Si hay clave. La clave misma no entra en el estado. */
  readonly hasKey: boolean;
  readonly remembered: boolean;
  readonly open: boolean;

  setOpen(open: boolean): void;
  setModel(model: ModelId): void;
  connect(key: string, remember: boolean): void;
  disconnect(): void;
}

const storedModel = (): ModelId => {
  try {
    const value = localStorage.getItem(MODEL);
    return isModelId(value) ? value : DEFAULT_MODEL;
  } catch {
    return DEFAULT_MODEL;
  }
};

export const useSettings = create<SettingsState>()((set) => ({
  model: storedModel(),
  hasKey: readKey() !== null,
  remembered: isRemembered(),
  open: false,

  setOpen: (open) => set({ open }),

  setModel(model) {
    set({ model });
    try {
      localStorage.setItem(MODEL, model);
    } catch {
      // Sin almacenamiento, la elección dura hasta recargar.
    }
  },

  connect(key, remember) {
    saveKey(key, remember);
    set({ hasKey: true, remembered: isRemembered(), open: false });
    void useApp.getState().leaveDemo();
  },

  disconnect() {
    forgetKey();
    set({ hasKey: false, remembered: false });
  },
}));

/** Proveedor con la clave y el modelo del momento, o `null` si todavía no hay clave. */
export function currentProvider(): ModelProvider | null {
  const apiKey = readKey();
  if (!apiKey) return null;
  const { model } = useSettings.getState();
  return {
    async *stream(request) {
      // El SDK se descarga solo cuando hace falta: la demostración no lo necesita.
      const { createAnthropicProvider } = await import('../ai/anthropic').catch(() => {
        throw new ModelError('network');
      });
      yield* createAnthropicProvider({ apiKey, model }).stream(request);
    },
  };
}

/** Envía el pedido o, si falta la clave, abre la pantalla para ponerla sin perder lo escrito. */
export function sendDraft(text: string): void {
  const provider = currentProvider();
  if (provider) void useApp.getState().send(text, provider);
  else {
    useApp.getState().setDraft(text);
    useSettings.getState().setOpen(true);
  }
}
