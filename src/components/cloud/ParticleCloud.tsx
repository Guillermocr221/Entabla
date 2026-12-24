import { type RefObject, useEffect, useRef } from 'react';
import { HEADER_HEIGHT, ROW_HEIGHT, tableHeight } from '../../engine/layout';
import { type Change, findTable, type Schema } from '../../engine/types';
import { useApp } from '../../store';
import { onMotionChange, reducedMotion } from '../../store/motion';
import { useVoice, voice } from '../../store/voice';
import { locate } from '../diagram/locator';
import { type Cloud, createCloud } from './cloud';
import { currentMode } from './mode';

/** Cubre toda la pantalla para que las partículas lleguen al diagrama, y deja pasar los clics. */
export function ParticleCloud({ home }: { home: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = home.current;
    if (!canvas.current || !element) return;
    const cloud = createCloud({
      canvas: canvas.current,
      sphere: () => {
        const box = element.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2, r: Math.min(box.width, box.height) * 0.36 };
      },
      locate,
      volume: voice.level,
    });
    cloud.resize();
    cloud.setCalm(reducedMotion());

    // La esfera cambia de lugar o tamaño cuando cambia el panel que la contiene.
    const observer = new ResizeObserver(() => cloud.resize());
    observer.observe(element);
    if (element.parentElement) observer.observe(element.parentElement);
    const onResize = () => cloud.resize();
    window.addEventListener('resize', onResize);
    const offMotion = onMotionChange(() => cloud.setCalm(reducedMotion()));

    const syncMode = () => cloud.setMode(currentMode({ ...useVoice.getState(), phase: useApp.getState().phase }));
    syncMode();
    const offVoice = useVoice.subscribe(syncMode);
    const offStore = useApp.subscribe((s, before) => {
      if (s.phase !== before.phase) syncMode();
      if (s.lastChanges !== before.lastChanges) for (const c of s.lastChanges) flyTo(cloud, s.schema, c);
    });
    return () => {
      offStore();
      offVoice();
      offMotion();
      window.removeEventListener('resize', onResize);
      observer.disconnect();
      cloud.destroy();
    };
  }, [home]);

  return <canvas ref={canvas} aria-hidden="true" data-testid="cloud" className="pointer-events-none fixed inset-0 z-30 size-full" />;
}

function flyTo(cloud: Cloud, schema: Schema, change: Change): void {
  const toTable = (name: string, count: number) => {
    const table = findTable(schema, name);
    if (table) cloud.fly({ table: name, top: 0, height: tableHeight(table), outline: true }, count);
  };
  switch (change.kind) {
    case 'table-added':
      return toTable(change.table, 70);
    case 'table-renamed':
      return toTable(change.to, 14);
    case 'ref-added': {
      const ref = schema.refs.find((r) => r.table === change.table && r.column === change.column);
      return ref && toTable(ref.refTable, 14);
    }
    case 'column-added':
    case 'column-changed': {
      const row = findTable(schema, change.table)?.columns.findIndex((c) => c.name === change.column) ?? -1;
      if (row >= 0) {
        cloud.fly({ table: change.table, top: HEADER_HEIGHT + row * ROW_HEIGHT, height: ROW_HEIGHT, outline: false }, 6);
      }
    }
  }
}
