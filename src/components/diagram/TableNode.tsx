import { Handle, type Node, type NodeProps, Position } from '@xyflow/react';
import { memo, useState } from 'react';
import type { Column, Table } from '../../engine/types';
import { t } from '../../i18n';
import { useApp } from '../../store';

export interface TableData extends Record<string, unknown> {
  readonly table: Table;
  /** Columnas con relación saliente. */
  readonly foreign: ReadonlySet<string>;
  readonly hot: boolean;
  readonly hotColumns: ReadonlySet<string>;
}

export type TableNodeType = Node<TableData, 'table'>;

export const TableNode = memo(function TableNode({ data }: NodeProps<TableNodeType>) {
  const { table, foreign, hot, hotColumns } = data;
  const marksOf = (c: Column) => [c.pk && 'PK', foreign.has(c.name) && 'FK', c.uq && 'UQ'].filter(Boolean).join(' ');
  // Todas las filas reservan el mismo ancho para que los nombres queden alineados.
  const marksWidth = table.columns.some((c) => marksOf(c).length > 2) ? 'min-w-10' : 'min-w-6';
  // Qué nombre se edita: `''` es el de la tabla.
  const [editing, setEditing] = useState<string | null>(null);
  const edit = (key: string) => {
    if (!useApp.getState().busy) setEditing(key);
  };
  const finish = (column: string | null, value: string | null) => {
    setEditing(null);
    if (value !== null) useApp.getState().rename(table.name, column, value);
  };

  return (
    <article
      data-table={table.name}
      data-hot={hot || undefined}
      className={`w-[244px] animate-pop overflow-hidden rounded-[10px] bg-white pb-1.5 text-ink shadow-[0_8px_24px_#00201b73] select-none ${
        hot ? 'outline-3 outline-offset-2 outline-accent' : ''
      }`}
    >
      <h3
        title={table.name}
        onDoubleClick={() => edit('')}
        className={`flex h-10 items-center px-3 font-title font-bold ${hot ? 'bg-accent' : 'bg-head'}`}
      >
        {editing === '' ? (
          <NameInput value={table.name} onDone={(v) => finish(null, v)} />
        ) : (
          <span className="truncate">{table.name}</span>
        )}
      </h3>
      <ul>
        {table.columns.map((c) => {
          const fk = foreign.has(c.name);
          const isHot = hotColumns.has(c.name);
          return (
            <li
              key={c.name}
              data-column={c.name}
              data-hot={isHot || undefined}
              className={`flex h-7 animate-row items-center gap-1.5 px-2.5 text-sm ${isHot ? 'bg-hot' : ''}`}
            >
              <span className={`${marksWidth} shrink-0 text-xs font-semibold ${fk ? 'text-fk' : 'text-key'}`}>{marksOf(c)}</span>
              <span
                title={c.name}
                onDoubleClick={() => edit(c.name)}
                className={`min-w-0 flex-1 truncate ${c.pk ? 'font-semibold' : ''}`}
              >
                {editing === c.name ? (
                  <NameInput value={c.name} onDone={(v) => finish(c.name, v)} />
                ) : (
                  `${c.name}${c.nn || c.pk ? '' : '?'}`
                )}
              </span>
              <span title={c.type} className="max-w-[104px] shrink-0 truncate text-[13px] text-type">
                {c.type}
              </span>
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

function NameInput({ value, onDone }: { value: string; onDone: (value: string | null) => void }) {
  return (
    <input
      autoFocus
      aria-label={t.newName}
      defaultValue={value}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => onDone(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') onDone(e.currentTarget.value);
        if (e.key === 'Escape') onDone(null);
      }}
      className="nodrag nopan h-6 w-full rounded border border-key bg-white px-1 text-ink select-text"
    />
  );
}
