/** Fuera del navegador (en las pruebas) no hay preferencia que consultar. */
const query = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

export const reducedMotion = (): boolean => query?.matches ?? true;

export const onMotionChange = (listener: () => void): (() => void) => {
  query?.addEventListener('change', listener);
  return () => query?.removeEventListener('change', listener);
};
