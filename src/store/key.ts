/**
 * La clave de la API. Vive en `sessionStorage` y desaparece al cerrar la pestaña;
 * solo pasa a `localStorage` si la persona lo marca. No se guarda en el estado de la app
 * ni en el proyecto, para que no pueda salir en una exportación.
 */
const NAME = 'entabla:clave';

/** Respaldo si el navegador bloquea el almacenamiento. */
let memory: string | null = null;

const stores = (): Storage[] => {
  try {
    return [sessionStorage, localStorage];
  } catch {
    return [];
  }
};

export const looksLikeKey = (text: string): boolean => /^sk-ant-(?!admin)[\w-]{16,}$/.test(text);

/** Detecta una clave pegada por error dentro de un mensaje. */
export const containsKey = (text: string): boolean => /sk-ant-[\w-]{16,}/.test(text);

/** Última barrera: nada con forma de clave llega a un proyecto guardado o exportado. */
export const withoutKeys = (text: string): string => text.replace(/sk-ant-[\w-]{16,}/g, '[clave eliminada]');

export function readKey(): string | null {
  for (const store of stores()) {
    const key = store.getItem(NAME);
    if (key) return key;
  }
  return memory;
}

export function isRemembered(): boolean {
  return Boolean(stores()[1]?.getItem(NAME));
}

export function saveKey(key: string, remember: boolean): void {
  forgetKey();
  try {
    const store = stores()[remember ? 1 : 0];
    if (store) store.setItem(NAME, key);
    else memory = key;
  } catch {
    memory = key;
  }
}

export function forgetKey(): void {
  memory = null;
  for (const store of stores()) store.removeItem(NAME);
}
