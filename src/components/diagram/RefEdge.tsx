import { type Edge, type EdgeProps, useInternalNode } from '@xyflow/react';
import { memo } from 'react';
import { edgePath } from './geometry';

export interface RefData extends Record<string, unknown> {
  readonly row: number;
  readonly refRow: number;
  readonly one: boolean;
  readonly hot: boolean;
}

export type RefEdgeType = Edge<RefData, 'ref'>;

export const RefEdge = memo(function RefEdge({ id, source, target, data }: EdgeProps<RefEdgeType>) {
  const from = useInternalNode(source)?.internals.positionAbsolute;
  const to = useInternalNode(target)?.internals.positionAbsolute;
  if (!from || !to || !data) return null;
  return (
    <path
      data-ref={id}
      d={edgePath(from, data.row, to, data.refRow, data.one)}
      pathLength={1}
      fill="none"
      strokeLinecap="round"
      className={`animate-draw ${data.hot ? 'stroke-accent stroke-[2.6]' : 'stroke-edge stroke-2'}`}
    />
  );
});
