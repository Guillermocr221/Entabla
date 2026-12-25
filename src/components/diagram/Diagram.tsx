import {
  Background,
  type OnNodesChange,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { layout, TABLE_WIDTH, tableHeight } from '../../engine/layout';
import { findTable, isUniqueAlone, type Schema } from '../../engine/types';
import { useT } from '../../i18n';
import { useApp } from '../../store';
import { reducedMotion } from '../../store/motion';
import type { Size } from './geometry';
import { RefEdge, type RefEdgeType } from './RefEdge';
import { TABLE_HELP, type TableData, TableNode, type TableNodeType } from './TableNode';
import { useAnimatedPositions } from './useAnimatedPositions';
import { setLocator } from './locator';

const nodeTypes = { table: TableNode };
const edgeTypes = { ref: RefEdge };

export const Diagram = () => (
  <ReactFlowProvider>
    <Canvas />
  </ReactFlowProvider>
);

function Canvas() {
  const t = useT();
  const { schema, pins, highlights, focus, autoFrame, pin, setAutoFrame } = useApp();
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const targets = useMemo(() => layout(schema, pins), [schema, pins]);
  const { positions, hold, release, move, positionOf } = useAnimatedPositions({
    tables: schema.tables,
    targets,
    size,
    focus,
    autoFrame,
  });

  const { getViewport } = useReactFlow();
  useEffect(() => {
    // La nube pregunta en cada fotograma, fuera del render: posición de la tabla más desplazamiento y zoom del lienzo.
    setLocator((name) => {
      const at = positionOf(name);
      const origin = box.current?.getBoundingClientRect();
      if (!at || !origin) return null;
      const { x, y, zoom } = getViewport();
      return { x: origin.left + x + at.x * zoom, y: origin.top + y + at.y * zoom, zoom };
    });
    return () => setLocator(() => null);
  }, [positionOf, getViewport]);

  const data = useMemo(() => tableData(schema, highlights), [schema, highlights]);
  const edges = useMemo(() => refEdges(schema, highlights, t.edge), [schema, highlights, t]);
  const nodes = schema.tables.map((table): TableNodeType => {
    const height = tableHeight(table);
    return {
      id: table.name,
      type: 'table',
      position: positions[table.name] ?? targets[table.name] ?? { x: 0, y: 0 },
      width: TABLE_WIDTH,
      height,
      // La tarjeta tiene medidas fijas, así que React Flow no necesita esperar a medirla.
      measured: { width: TABLE_WIDTH, height },
      data: data.get(table.name) as TableData,
      // La tarjeta ya se describe sola; «node» no le dice nada a quien usa un lector de pantalla.
      domAttributes: { 'aria-roledescription': undefined },
    };
  });

  const onNodesChange = useCallback<OnNodesChange<TableNodeType>>(
    (changes) => {
      for (const c of changes.getByType('position')) if (c.position && c.dragging) move(c.id, c.position);
    },
    [move],
  );

  return (
    <main ref={box} aria-label={t.diagram} className="relative min-h-0 min-w-0 overflow-clip [grid-area:stage]">
      <ReactFlow<TableNodeType, RefEdgeType>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStart={(_, node) => {
          hold(node.id);
          setAutoFrame(false);
        }}
        onNodeDragStop={(_, node) => {
          release(node.id);
          pin(node.id, node.position);
        }}
        // Los movimientos del encuadre automático llegan sin evento.
        onMove={(event) => event && setAutoFrame(false)}
        attributionPosition="bottom-left"
        minZoom={0.2}
        maxZoom={2.2}
        nodeDragThreshold={4}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        disableKeyboardA11y
        elementsSelectable={false}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        // La barra espaciadora queda libre para el micrófono.
        panActivationKeyCode={null}
      >
        <Background gap={26} size={2.4} color="var(--color-dots)" />
      </ReactFlow>
      <p id={TABLE_HELP} hidden>
        {t.tableHelp}
      </p>
      <p data-testid="summary" className="pointer-events-none absolute top-3 left-4 text-sm text-accent">
        {schema.tables.length ? t.summary(schema.tables.length, schema.refs.length) : t.emptyCanvas}
      </p>
      <ViewControls />
    </main>
  );
}

function ViewControls() {
  const t = useT();
  const { zoomIn, zoomOut } = useReactFlow();
  const setAutoFrame = useApp((s) => s.setAutoFrame);
  const tidy = useApp((s) => s.tidy);
  const zoom = (change: typeof zoomIn) => {
    setAutoFrame(false);
    void change({ duration: reducedMotion() ? 0 : 200 });
  };
  const button = (label: string, onClick: () => void, content: ReactNode = label) => (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="min-h-11 min-w-11 rounded-[10px] px-3 text-[15px] hover:bg-white/10"
    >
      {content}
    </button>
  );
  return (
    <div className="absolute right-3 bottom-3 z-10 flex rounded-xl bg-panel">
      {button(t.zoomOut, () => zoom(zoomOut), '−')}
      {button(t.zoomIn, () => zoom(zoomIn), '+')}
      {button(t.fit, () => setAutoFrame(true))}
      {button(t.tidy, tidy)}
    </div>
  );
}

function tableData(schema: Schema, highlights: ReadonlySet<string>): Map<string, TableData> {
  return new Map(
    schema.tables.map((table) => [
      table.name,
      {
        table,
        foreign: new Map(schema.refs.filter((r) => r.table === table.name).map((r) => [r.column, `${r.refTable}.${r.refColumn}`])),
        hot: highlights.has(table.name),
        hotColumns: new Set(table.columns.map((c) => c.name).filter((c) => highlights.has(`${table.name}.${c}`))),
      },
    ]),
  );
}

function refEdges(schema: Schema, highlights: ReadonlySet<string>, describe: (from: string, to: string) => string): RefEdgeType[] {
  return schema.refs.flatMap((r) => {
    const table = findTable(schema, r.table);
    const row = table?.columns.findIndex((c) => c.name === r.column) ?? -1;
    const refRow = findTable(schema, r.refTable)?.columns.findIndex((c) => c.name === r.refColumn) ?? -1;
    const column = table?.columns[row];
    if (!table || !column || refRow < 0) return [];
    return {
      id: `${r.table}.${r.column}>${r.refTable}.${r.refColumn}`,
      type: 'ref' as const,
      source: r.table,
      target: r.refTable,
      ariaLabel: describe(`${r.table}.${r.column}`, `${r.refTable}.${r.refColumn}`),
      data: { row, refRow, one: isUniqueAlone(table, column), hot: highlights.has(`${r.table}.${r.column}`) },
    };
  });
}

function useSize(ref: React.RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
