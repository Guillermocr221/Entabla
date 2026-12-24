import { Handle, type Node, type NodeProps, Position, useReactFlow } from '@xyflow/react';
import { type FocusEvent, type KeyboardEvent, memo, type MouseEvent, useState } from 'react';
import { HEADER_HEIGHT, ROW_HEIGHT, TABLE_WIDTH } from '../../engine/layout';
import type { Column, Table } from '../../engine/types';
import { useT } from '../../i18n';
import { useApp } from '../../store';
import { reducedMotion } from '../../store/motion';

export interface TableData extends Record<string, unknown> {
  readonly table: Table;
  /** Columnas con relación saliente, y a dónde apuntan. */
  readonly foreign: ReadonlyMap<string, string>;
  readonly hot: boolean;
  readonly hotColumns: ReadonlySet<string>;
}

export type TableNodeType = Node<TableData, 'table'>;

/** Texto oculto que explica las teclas. Lo escribe el diagrama una sola vez. */
export const TABLE_HELP = 'table-help';

/** Cuánto se mueve la tabla con cada flecha. */
const STEP = 24;
const ARROWS: Record<string, { readonly x: number; readonly y: number }> = {
  ArrowLeft: { x: -STEP, y: 0 },
  ArrowRight: { x: STEP, y: 0 },
  ArrowUp: { x: 0, y: -STEP },
  ArrowDown: { x: 0, y: STEP },
};
const FOCUS = 'cursor-[inherit] text-left -outline-offset-2 focus-visible:outline-key';

export const TableNode = memo(function TableNode({ data, positionAbsoluteX: x, positionAbsoluteY: y }: NodeProps<TableNodeType>) {
  const t = useT();
  const { getViewport, setCenter } = useReactFlow();
  const { table, foreign, hot, hotColumns } = data;
  const marksOf = (c: Column) => [c.pk && 'PK', foreign.has(c.name) && 'FK', c.uq && 'UQ'].filter(Boolean).join(' ');
  // Todas las filas reservan el mismo ancho para que los nombres queden alineados.
  const marksWidth = table.columns.some((c) => marksOf(c).length > 2) ? 'min-w-10' : 'min-w-6';
  // Qué nombre se edita: `''` es el de la tabla.
  const [editing, setEditing] = useState<string | null>(null);
  const edit = (key: string) => {
    if (!useApp.getState().busy) setEditing(key);
  };
  // Un clic del teclado o del lector de pantalla llega sin botón del ratón: vale como el doble clic.
  const editByKey = (key: string) => (e: MouseEvent) => e.detail === 0 && edit(key);
  const finish = (row: number, value: string | null, byKey: boolean) => {
    const at = useApp.getState().schema.tables.findIndex((other) => other.name === table.name);
    setEditing(null);
    if (value !== null) useApp.getState().rename(table.name, table.columns[row]?.name ?? null, value);
    // Con otro nombre la tarjeta es nueva: se busca por su lugar para no perder el foco.
    if (byKey) requestAnimationFrame(() => focusRow(useApp.getState().schema.tables[at]?.name, row));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const arrow = ARROWS[e.key];
    if (!arrow || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (e.shiftKey) {
      const { pins, pin, setAutoFrame } = useApp.getState();
      const from = pins[table.name] ?? { x, y };
      setAutoFrame(false);
      pin(table.name, { x: from.x + arrow.x, y: from.y + arrow.y });
      return;
    }
    const row = Number((e.target as HTMLElement).dataset.row);
    if (arrow.y) focusRow(table.name, row + Math.sign(arrow.y));
  };
  /** Al llegar con el teclado a algo que está fuera de la vista, el lienzo se acerca. */
  const onFocus = (e: FocusEvent<HTMLElement>) => {
    const canvas = e.currentTarget.closest('.react-flow');
    if (!canvas || !e.target.matches(':focus-visible')) return;
    // Se calcula con el encuadre: el navegador ya pudo desplazar el lienzo por su cuenta, y eso se descarta.
    const view = getViewport();
    const row = Number(e.target.dataset.row ?? -1);
    const top = y + (row < 0 ? 0 : HEADER_HEIGHT + row * ROW_HEIGHT);
    const bottom = top + (row < 0 ? HEADER_HEIGHT : ROW_HEIGHT);
    const fits = (from: number, to: number, offset: number, size: number) => from * view.zoom + offset >= 0 && to * view.zoom + offset <= size;
    if (fits(x, x + TABLE_WIDTH, view.x, canvas.clientWidth) && fits(top, bottom, view.y, canvas.clientHeight)) return;
    useApp.getState().setAutoFrame(false);
    void setCenter(x + TABLE_WIDTH / 2, (top + bottom) / 2, { zoom: view.zoom, duration: reducedMotion() ? 0 : 200 });
  };

  return (
    <article
      data-table={table.name}
      data-hot={hot || undefined}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className={`w-[244px] animate-pop overflow-hidden rounded-[10px] bg-white pb-1.5 text-ink shadow-[0_8px_24px_#00201b73] select-none ${
        hot ? 'outline-3 outline-offset-2 outline-accent' : ''
      }`}
    >
      <h2
        title={table.name}
        onDoubleClick={() => edit('')}
        className={`flex h-10 items-center font-title font-bold ${hot ? 'bg-accent' : 'bg-head'}`}
      >
        {editing === '' ? (
          <span className="w-full px-3">
            <NameInput value={table.name} onDone={(v, byKey) => finish(-1, v, byKey)} />
          </span>
        ) : (
          <button type="button" data-row={-1} aria-describedby={TABLE_HELP} onClick={editByKey('')} className={`h-full w-full px-3 ${FOCUS}`}>
            <span className="block truncate">{table.name}</span>
          </button>
        )}
      </h2>
      <ul>
        {table.columns.map((c, row) => {
          const target = foreign.get(c.name);
          const isHot = hotColumns.has(c.name);
          const optional = !c.nn && !c.pk;
          const spoken = [target && t.pointsTo(target), optional && t.nullable].filter(Boolean).join(', ');
          const content = (
            <>
              <span className={`${marksWidth} shrink-0 text-xs font-semibold ${target ? 'text-fk' : 'text-key'}`}>{marksOf(c)}</span>
              <span
                title={c.name}
                onDoubleClick={() => edit(c.name)}
                className={`min-w-0 flex-1 truncate ${c.pk ? 'font-semibold' : ''}`}
              >
                {editing === c.name ? (
                  <NameInput value={c.name} onDone={(v, byKey) => finish(row, v, byKey)} />
                ) : (
                  `${c.name}${optional ? '?' : ''}`
                )}
              </span>
              <span title={c.type} className="max-w-[104px] shrink-0 truncate text-[13px] text-type">
                {c.type}
              </span>
              {spoken && <span className="sr-only">{spoken}</span>}
            </>
          );
          const line = 'flex h-full w-full items-center gap-1.5 px-2.5';
          return (
            <li key={c.name} data-column={c.name} data-hot={isHot || undefined} className={`h-7 animate-row text-sm ${isHot ? 'bg-hot' : ''}`}>
              {editing === c.name ? (
                <div className={line}>{content}</div>
              ) : (
                <button
                  type="button"
                  data-row={row}
                  // Solo la tabla está en el orden del tabulador; a las columnas se llega con las flechas.
                  tabIndex={-1}
                  onClick={editByKey(c.name)}
                  className={`${line} ${FOCUS}`}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {/* React Flow exige puntos de conexión para dibujar una arista; el trazo real va de fila a fila. */}
      <Handle type="source" position={Position.Left} className="invisible" />
      <Handle type="target" position={Position.Right} className="invisible" />
    </article>
  );
});

/** Fila -1: el nombre de la tabla. */
function focusRow(table: string | undefined, row: number): void {
  if (table) document.querySelector<HTMLElement>(`[data-table="${CSS.escape(table)}"] [data-row="${row}"]`)?.focus({ preventScroll: true });
}

function NameInput({ value, onDone }: { value: string; onDone: (value: string | null, byKey: boolean) => void }) {
  const t = useT();
  return (
    <input
      autoFocus
      aria-label={t.newName}
      defaultValue={value}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => onDone(e.currentTarget.value, false)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') onDone(e.currentTarget.value, true);
        if (e.key === 'Escape') onDone(null, true);
      }}
      className="nodrag nopan h-6 w-full rounded border border-key bg-white px-1 text-ink select-text"
    />
  );
}
