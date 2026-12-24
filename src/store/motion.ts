const query = window.matchMedia('(prefers-reduced-motion: reduce)');

export const reducedMotion = (): boolean => query.matches;
