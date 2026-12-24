import { TABLE_WIDTH } from '../../engine/layout';
import type { ScreenSpot } from '../diagram/locator';

export type CloudMode = 'idle' | 'listen' | 'think' | 'draw' | 'speak';

/** Tamaño, giro, turbulencia y calidez (0 claro, 1 coral) de cada estado. */
const MODES: Record<CloudMode, readonly [number, number, number, number]> = {
  idle: [1, 0.22, 0.05, 0],
  listen: [1.08, 0.35, 0.12, 1],
  think: [0.98, 1.7, 0.5, 0],
  draw: [0.9, 1.1, 0.26, 0],
  speak: [1, 0.5, 0.08, 0],
};

const FLIGHT_MS = 460;
const SMALL_SCREEN = 860;

export interface Sphere {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** A dónde vuela una partícula: el borde de una tabla o un punto de una franja (una columna). */
export interface Destination {
  readonly table: string;
  /** Desde el borde superior de la tabla, sin zoom. */
  readonly top: number;
  readonly height: number;
  readonly outline: boolean;
}

interface Flight {
  readonly to: Destination;
  readonly u: number;
  readonly v: number;
  readonly startsAt: number;
  readonly fromX: number;
  readonly fromY: number;
  readonly bend: number;
}

interface Particle {
  /** Altura en la esfera, radio de su paralelo y ángulo. */
  readonly h: number;
  readonly q: number;
  angle: number;
  readonly speed: number;
  readonly depth: number;
  x: number;
  y: number;
  flight: Flight | null;
}

interface Options {
  readonly canvas: HTMLCanvasElement;
  /** Centro y radio de la esfera en la pantalla. */
  sphere(): Sphere;
  locate(table: string): ScreenSpot | null;
  /** Volumen de quien habla, de 0 a 1. */
  volume(): number;
}

export interface Cloud {
  setMode(mode: CloudMode): void;
  fly(to: Destination, count: number): void;
  /** Vuelve a medir la pantalla y el lugar de la esfera. */
  resize(): void;
  /** Con `calm` la nube queda quieta y no hay vuelos. */
  setCalm(calm: boolean): void;
  destroy(): void;
}

/** Nube de partículas en un canvas. Se anima sola, fuera del ciclo de render de React. */
export function createCloud({ canvas, sphere, locate, volume }: Options): Cloud {
  const g = canvas.getContext('2d');
  let particles: Particle[] = [];
  let center: Sphere = { x: 0, y: 0, r: 0 };
  let mode: CloudMode = 'idle';
  let blend: number[] = [...MODES.idle];
  let calm = false;
  let clock = 0;
  let loudness = 0;
  let previous = performance.now();
  let frame = 0;

  const seed = (count: number) => {
    particles = Array.from({ length: count }, (_, i) => {
      const h = 1 - (2 * (i + 0.5)) / count;
      return {
        h,
        q: Math.sqrt(1 - h * h),
        angle: i * 2.399963,
        speed: Math.random(),
        depth: i % 3 ? 1 : 0.35 + 0.6 * Math.random(),
        x: center.x,
        y: center.y,
        flight: null,
      };
    });
  };

  const drawFlight = (p: Particle, f: Flight, now: number, spots: Map<string, ScreenSpot | null>): boolean => {
    const t = (now - f.startsAt) / FLIGHT_MS;
    if (t < 0) return false;
    if (!spots.has(f.to.table)) spots.set(f.to.table, locate(f.to.table));
    const spot = spots.get(f.to.table);
    if (!spot || t > 1.45) {
      p.flight = null;
      return false;
    }
    const u = Math.min(1, t);
    const ease = u * u * (3 - 2 * u);
    const curve = Math.sin(u * Math.PI) * f.bend;
    const toX = spot.x + f.u * TABLE_WIDTH * spot.zoom;
    const toY = spot.y + (f.to.top + f.v * f.to.height) * spot.zoom;
    p.x = f.fromX + (toX - f.fromX) * ease + curve * 0.3;
    p.y = f.fromY + (toY - f.fromY) * ease + curve;
    if (g) {
      g.globalAlpha = t > 1 ? Math.max(0, 1.5 - t) * 2 : 1;
      g.fillStyle = '#e6f5c8';
      g.fillRect(p.x - 1.3, p.y - 1.3, 2.6, 2.6);
    }
    return true;
  };

  const draw = (now: number) => {
    if (!g) return;
    const dt = calm ? 0 : Math.min(0.05, Math.max(0, now - previous) / 1000);
    previous = now;
    clock += dt;
    // Cada estado se mezcla poco a poco con el anterior.
    const ease = calm ? 1 : 1 - Math.exp(-dt * 4);
    blend = blend.map((v, i) => v + ((MODES[mode][i] ?? 0) - v) * ease);
    const [size = 1, spin = 0, turbulence = 0, warm = 0] = blend;
    const pulse = mode === 'speak' ? 0.07 * Math.sin(clock * 9) * Math.sin(clock * 3.1) : 0.02 * Math.sin(clock * 1.6);
    // Sube enseguida con la voz y baja más despacio.
    const heard = calm ? 0 : volume();
    loudness += (heard - loudness) * (1 - Math.exp(-dt * (heard > loudness ? 24 : 6)));
    const mix = (a: number, b: number) => Math.round(a + (b - a) * warm);
    const color = `rgb(${mix(230, 255)},${mix(245, 130)},${mix(200, 108)})`;
    const follow = calm ? 1 : 1 - Math.exp(-dt * 8);
    const dot = center.r < 50 ? 1.3 : 1.9;
    const spots = new Map<string, ScreenSpot | null>();

    g.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const p of particles) {
      if (p.flight && drawFlight(p, p.flight, now, spots)) continue;
      p.angle += dt * spin * (1 + turbulence * 3 * (p.speed - 0.4));
      const cx = Math.cos(p.angle) * p.q;
      const cz = Math.sin(p.angle) * p.q;
      const wave = (Math.sin(cx * 3.1 + clock * 1.7) + Math.sin(p.h * 4.3 - clock * 2.1) + Math.sin(cz * 3.7 + clock * 1.3)) / 3;
      const r = center.r * p.depth * (size + pulse + loudness * 0.22 + (turbulence + loudness * 0.3) * wave);
      const tilted = p.h * 0.94 - cz * 0.34;
      const near = (p.h * 0.34 + cz * 0.94 + 1) / 2;
      p.x += (center.x + cx * r - p.x) * follow;
      p.y += (center.y + tilted * r - p.y) * follow;
      const s = dot * (0.6 + 0.7 * near);
      g.globalAlpha = 0.18 + 0.8 * near;
      g.fillStyle = color;
      g.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    g.globalAlpha = 1;
  };

  const loop = (now: number) => {
    draw(now);
    frame = requestAnimationFrame(loop);
  };

  const cloud: Cloud = {
    setMode(next) {
      if (next === mode) return;
      mode = next;
      if (calm) draw(performance.now());
    },
    fly(to, count) {
      if (calm) return;
      const now = performance.now();
      for (let sent = 0, tries = 0; sent < count && tries < count * 6; tries++) {
        const p = particles[Math.floor(Math.random() * particles.length)];
        if (!p || p.flight) continue;
        sent++;
        let u = Math.random();
        let v = to.outline ? Math.random() : 0.5;
        if (to.outline) {
          const side = Math.random();
          if (side < 0.3) v = 0;
          else if (side < 0.6) v = 1;
          else u = side < 0.8 ? 0 : 1;
        }
        const bend = (Math.random() - 0.5) * 160;
        p.flight = { to, u, v, startsAt: now + Math.random() * 160, fromX: p.x, fromY: p.y, bend };
      }
    },
    resize() {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * scale;
      canvas.height = window.innerHeight * scale;
      g?.setTransform(scale, 0, 0, scale, 0, 0);
      center = sphere();
      const count = window.innerWidth < SMALL_SCREEN ? 480 : 1100;
      if (particles.length !== count) seed(count);
      if (calm) draw(performance.now());
    },
    setCalm(next) {
      calm = next;
      cancelAnimationFrame(frame);
      if (calm) {
        for (const p of particles) p.flight = null;
        draw(performance.now());
      } else frame = requestAnimationFrame(loop);
    },
    destroy: () => cancelAnimationFrame(frame),
  };
  return cloud;
}
