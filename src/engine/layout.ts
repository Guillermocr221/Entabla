import type { Schema, Table } from './types';

/** Medidas de una tarjeta. La hoja de estilos usa las mismas. */
export const TABLE_WIDTH = 244;
export const HEADER_HEIGHT = 40;
export const ROW_HEIGHT = 28;
export const TABLE_PADDING = 6;

const GAP_X = 96;
const GAP_Y = 44;
const MAX_COLUMN_HEIGHT = 900;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Positions = Readonly<Record<string, Point>>;

export const tableHeight = (table: Table): number =>
  HEADER_HEIGHT + ROW_HEIGHT * table.columns.length + TABLE_PADDING;

/**
 * Coloca las tablas de izquierda a derecha según de quién dependen.
 * Las fijadas (arrastradas a mano) conservan su lugar.
 */
export function layout(schema: Schema, pins: Positions = {}): Positions {
  const levels = dependencyLevels(schema);
  const columns: Table[][] = [];
  for (const table of schema.tables) (columns[levels.get(table.name) ?? 0] ??= []).push(table);

  const result: Record<string, Point> = {};
  const centers = new Map<string, number>();
  let x = 0;

  for (const column of columns) {
    // Un ciclo puede dejar un nivel vacío.
    if (!column) continue;
    for (const part of splitByHeight(sortByParents(column, schema, centers))) {
      let y = -part.reduce((sum, t) => sum + tableHeight(t) + GAP_Y, -GAP_Y) / 2;
      for (const table of part) {
        const height = tableHeight(table);
        const point = pins[table.name] ?? { x, y };
        result[table.name] = point;
        centers.set(table.name, point.y + height / 2);
        y += height + GAP_Y;
      }
      x += TABLE_WIDTH + GAP_X;
    }
  }
  return result;
}

/** Nivel 0: no depende de nadie. Un ciclo se corta en la tabla que lo cierra. */
function dependencyLevels(schema: Schema): Map<string, number> {
  const levels = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (name: string): number => {
    const known = levels.get(name);
    if (known !== undefined) return known;
    if (visiting.has(name)) return 0;
    visiting.add(name);
    let level = 0;
    for (const r of schema.refs) if (r.table === name && r.refTable !== name) level = Math.max(level, visit(r.refTable) + 1);
    visiting.delete(name);
    levels.set(name, level);
    return level;
  };
  for (const t of schema.tables) visit(t.name);
  return levels;
}

/** Acerca cada tabla a la altura de las que referencia, para que las líneas se crucen menos. */
function sortByParents(tables: readonly Table[], schema: Schema, centers: ReadonlyMap<string, number>): Table[] {
  const weight = (table: Table): number => {
    const ys = schema.refs.filter((r) => r.table === table.name).flatMap((r) => centers.get(r.refTable) ?? []);
    return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
  };
  return tables
    .map((table) => ({ table, weight: weight(table) }))
    .sort((a, b) => a.weight - b.weight)
    .map((e) => e.table);
}

function splitByHeight(tables: readonly Table[]): Table[][] {
  const parts: Table[][] = [];
  let height = Infinity;
  for (const table of tables) {
    const h = tableHeight(table);
    if (height + h > MAX_COLUMN_HEIGHT) {
      parts.push([]);
      height = 0;
    }
    parts.at(-1)?.push(table);
    height += h + GAP_Y;
  }
  return parts;
}
