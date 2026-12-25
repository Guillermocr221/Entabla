/**
 * Con el micrófono siempre abierto, el dictado también oye la voz de la app por los altavoces.
 * Aquí se compara lo oído con lo que la app acaba de decir, para quedarse solo con lo de la persona.
 */

/**
 * Cuándo empezó a oírse la frase respecto a la voz de la app:
 * `during` mientras habla, `tail` justo al callarse, `late` cuando solo puede ser una transcripción retrasada.
 */
export type EchoMoment = 'during' | 'tail' | 'late';

/** Palabras que bastan por sí solas para interrumpir. */
const INTERRUPTIONS = new Set(
  (
    'no si para espera alto oye claude detente basta callate silencio stop ok vale correcto exacto claro dale gracias ' +
    'wait hey enough quiet pause yes yeah right exactly sure thanks'
  ).split(' '),
);
/** Con menos letras, parecerse a un trozo de frase no significa nada. */
const SHORT = 5;

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** Solo letras y números, para comparar sin mayúsculas, tildes ni signos. */
export const letters = (text: string) => normalize(text).replaceAll(' ', '');

/** Errores mínimos para encontrar cada prefijo de `heard` en cualquier parte de `spoken`. */
function prefixErrors(heard: string, spoken: string): number[] {
  const errors = [0];
  let row = new Array<number>(spoken.length + 1).fill(0);
  for (let i = 1; i <= heard.length; i++) {
    const next = [i];
    for (let j = 1; j <= spoken.length; j++) {
      const same = heard[i - 1] === spoken[j - 1] ? 0 : 1;
      next.push(Math.min((row[j - 1] ?? 0) + same, (row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1));
    }
    row = next;
    errors.push(Math.min(...row));
  }
  return errors;
}

/** Desde qué palabra habla la persona, o `null` si por ahora todo parece eco. */
export function findSpeech(words: readonly string[], utterances: readonly string[], moment: EchoMoment): number | null {
  const spoken = letters(utterances.join(' '));
  const spokenWords = new Set(normalize(utterances.join(' ')).split(' '));

  // El eco es el comienzo que mejor encaja: acertar una letra suma y fallarla resta.
  const heard = words.map(letters);
  const errors = prefixErrors(heard.join(''), spoken);
  let skip = 0;
  let skipped = 0;
  let best = 0;
  let length = 0;
  let known = true;
  heard.forEach((word, i) => {
    length += word.length;
    known &&= spokenWords.has(word);
    const score = (errors[length] ?? 0) - length * 0.4;
    if (score >= best || (length < SHORT && !known)) return;
    best = score;
    skip = i + 1;
    skipped = length;
  });
  // Pasado un momento, repetir unas palabras de la app es contestarle; solo la frase casi entera es eco.
  if (moment === 'late' && !utterances.some((u) => skipped >= letters(u).length * 0.6)) return 0;

  const rest = heard.slice(skip).filter(Boolean);
  const text = rest.join('');
  if (!text) return null;
  // Coincidir en una o dos palabras («agrega…» tras «Agrego…») es hablar de lo mismo, no eco.
  const from = skip <= 2 ? 0 : skip;
  if (rest.some((word) => INTERRUPTIONS.has(word) && !spokenWords.has(word))) return from;
  if (moment === 'during' && (rest.length < 2 || text.length < SHORT + 1)) return null;
  if (text.length < SHORT) return [...spokenWords].some((word) => word.startsWith(text)) ? null : from;
  const similar = (prefixErrors(text, spoken).at(-1) ?? 0) / text.length;
  return similar <= (moment === 'during' ? 0.5 : 0.4) ? null : from;
}
