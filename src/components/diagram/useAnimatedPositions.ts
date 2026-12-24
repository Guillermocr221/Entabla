import { useReactFlow } from '@xyflow/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point, Positions } from '../../engine/layout';
import type { Table } from '../../engine/types';
import { reducedMotion } from '../../store/motion';
import { frameViewport, type Size } from './geometry';

const SPEED = 7;

interface Options {
  readonly tables: readonly Table[];
  readonly targets: Positions;
  readonly size: Size;
  readonly focus: string | null;
  readonly autoFrame: boolean;
}

/**
 * Lleva cada tabla y el encuadre hacia su destino, fotograma a fotograma.
 * Con transiciones CSS las líneas no seguirían a las tarjetas, porque se calculan con la posición real.
 */
export function useAnimatedPositions(options: Options) {
  const { getViewport, setViewport } = useReactFlow();
  const [positions, setPositions] = useState<Positions>({});
  const live = useRef<Positions>({});
  const dragging = useRef(new Set<string>());
  const { tables, targets, size, focus, autoFrame } = options;

  useEffect(() => {
    const goal = autoFrame ? frameViewport(tables, targets, size, focus) : null;
    let frame = 0;
    let previous = performance.now();

    const tick = (now: number) => {
      const elapsed = Math.min(0.05, Math.max(0, now - previous) / 1000);
      previous = now;
      const k = reducedMotion() ? 1 : 1 - Math.exp(-elapsed * SPEED);
      let far = 0;

      const next: Record<string, Point> = {};
      for (const [name, target] of Object.entries(targets)) {
        const from = live.current[name] ?? target;
        const held = dragging.current.has(name);
        const dx = target.x - from.x;
        const dy = target.y - from.y;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        if (held) next[name] = from;
        else if (distance < 0.2) next[name] = target;
        else {
          next[name] = { x: from.x + dx * k, y: from.y + dy * k };
          far = Math.max(far, distance);
        }
      }
      live.current = next;
      setPositions(next);

      if (goal) {
        const view = getViewport();
        const dx = goal.x - view.x;
        const dy = goal.y - view.y;
        const dz = goal.zoom - view.zoom;
        const distance = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz) * 500);
        if (distance < 0.2) void setViewport(goal);
        else {
          void setViewport({ x: view.x + dx * k, y: view.y + dy * k, zoom: view.zoom + dz * k });
          far = Math.max(far, distance);
        }
      }
      if (far > 0) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [tables, targets, size, focus, autoFrame, getViewport, setViewport]);

  const hold = useCallback((name: string) => void dragging.current.add(name), []);
  const release = useCallback((name: string) => void dragging.current.delete(name), []);
  const move = useCallback((name: string, point: Point) => {
    live.current = { ...live.current, [name]: point };
    setPositions(live.current);
  }, []);

  /** Dónde está ahora la tabla, a mitad de la animación si la hay. */
  const positionOf = useCallback((name: string): Point | undefined => live.current[name], []);

  return { positions, hold, release, move, positionOf };
}
