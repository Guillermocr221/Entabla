/** Esquina superior izquierda de una tabla en la pantalla, en píxeles. */
export interface ScreenSpot {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

type Locator = (table: string) => ScreenSpot | null;

let locator: Locator = () => null;

/** El diagrama registra aquí cómo ubicar sus tablas, y la nube lo consulta sin pasar por React. */
export const setLocator = (next: Locator): void => void (locator = next);

export const locate: Locator = (table) => locator(table);
