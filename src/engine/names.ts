export const MAX_NAME = 60;

/** Minúsculas, sin tildes ni ñ, solo `[a-z0-9_]` y como máximo 60 caracteres. */
export function normalizeName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+/, '')
    .slice(0, MAX_NAME)
    .replace(/_+$/, '');
}
