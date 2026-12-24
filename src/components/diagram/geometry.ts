import type { Viewport } from '@xyflow/react';
import { HEADER_HEIGHT, type Point, type Positions, ROW_HEIGHT, TABLE_WIDTH, tableHeight } from '../../engine/layout';
import type { Table } from '../../engine/types';

export interface Size {
  readonly width: number;
  readonly height: number;
}

const rowY = (origin: Point, row: number): number => origin.y + HEADER_HEIGHT + ROW_HEIGHT * (row + 0.5);

/** Trazo de fila a fila: barra en el lado 1 y pata de gallo en el lado N. */
export function edgePath(from: Point, fromRow: number, to: Point, toRow: number, one: boolean): string {
  const ya = rowY(from, fromRow);
  const yb = rowY(to, toRow);
  // Si están una sobre otra, la línea sale y entra por la derecha.
  const apart = Math.abs(from.x - to.x) > TABLE_WIDTH * 0.8;
  const da = apart && from.x > to.x ? -1 : 1;
  const db = apart ? -da : 1;
  const xa = from.x + (da > 0 ? TABLE_WIDTH : 0);
  const xb = to.x + (db > 0 ? TABLE_WIDTH : 0);
  const bend = apart ? Math.max(44, Math.abs(xa - xb) * 0.5) : 64;
  const line = `M${xb} ${yb}H${xb + db * 14}C${xb + db * bend} ${yb} ${xa + da * bend} ${ya} ${xa + da * 14} ${ya}H${xa}`;
  const bar = (x: number, y: number) => `M${x} ${y - 6}v12`;
  const foot = `M${xa + da * 13} ${ya}L${xa} ${ya - 7}M${xa + da * 13} ${ya}L${xa} ${ya + 7}`;
  return line + bar(xb + db * 9, yb) + (one ? bar(xa + da * 9, ya) : foot);
}

/** Encuadre que muestra todo el diagrama o, si no cabe, sigue a la tabla `focus`. */
export function frameViewport(tables: readonly Table[], positions: Positions, size: Size, focus: string | null): Viewport | null {
  const boxes = tables.flatMap((t) => {
    const p = positions[t.name];
    return p ? [{ name: t.name, x: p.x, y: p.y, h: tableHeight(t) }] : [];
  });
  if (!boxes.length || !size.width || !size.height) return null;

  const left = Math.min(...boxes.map((b) => b.x));
  const right = Math.max(...boxes.map((b) => b.x)) + TABLE_WIDTH;
  const top = Math.min(...boxes.map((b) => b.y));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  const width = Math.max(1, size.width - 48);
  const height = Math.max(1, size.height - 120);

  // Durante el dibujo el texto debe poder leerse; al terminar se muestra todo.
  const smallest = focus === null ? 0.2 : size.width < 620 ? 0.72 : 0.42;
  const zoom = Math.max(smallest, Math.min(1.1, width / (right - left), height / (bottom - top)));
  let cx = (left + right) / 2;
  let cy = (top + bottom) / 2;
  const target = boxes.find((b) => b.name === focus);
  if (target) {
    if ((right - left) * zoom > width) cx = target.x + TABLE_WIDTH / 2;
    if ((bottom - top) * zoom > height) cy = target.y + target.h / 2;
  }
  return { zoom, x: size.width / 2 - cx * zoom, y: size.height / 2 - 8 - cy * zoom };
}
