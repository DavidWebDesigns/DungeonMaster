/**
 * Antorchas de pared (solo dibujo): dónde van y cuánta luz cálida dejan en los tiles de alrededor. Cuelgan de los
 * muros que dan a suelo con dueño (reclamado o de sala), repartidas cada pocos tiles en diagonal para que no
 * formen filas. La luz se pinta en el color de los tiles (un charco cálido que se apaga con la distancia), sin luces
 * de verdad: caben cientos sin coste. Puro y probado; `torchView.ts` dibuja los soportes y las llamas.
 */
import type { RGB } from './palette';

/** Una antorcha: el muro del que cuelga, el suelo al que alumbra y la dirección del muro al suelo. */
export interface TorchSpot {
  wall: number;
  floor: number;
  dx: number;
  dy: number;
}

/** Cada cuántos tiles de muro hay una antorcha (en filas y en columnas). */
export const TORCH_SPACING = 5;
/** Tiles hasta donde llega la luz de una antorcha. */
export const TORCH_REACH = 2.6;
/** Cuánto aclara la luz de una antorcha en el centro del charco. */
export const TORCH_STRENGTH = 0.85;

/** Orden en que se busca el suelo junto al muro: abajo, derecha, arriba, izquierda. */
const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

/** Antorchas del mapa: muros elegidos en diagonal (x + 2y múltiplo de `TORCH_SPACING`) junto a suelo iluminable. */
export function torchSpots(
  width: number,
  height: number,
  isWall: (i: number) => boolean,
  isLit: (i: number) => boolean,
): TorchSpot[] {
  const out: TorchSpot[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if ((x + 2 * y) % TORCH_SPACING !== 0) continue;
      const wall = y * width + x;
      if (!isWall(wall)) continue;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const floor = ny * width + nx;
        if (isWall(floor) || !isLit(floor)) continue;
        out.push({ wall, floor, dx, dy });
        break;
      }
    }
  return out;
}

/** Luz de las antorchas en cada tile (0 a 1): la más fuerte de las que le llegan, con caída suave. */
export function torchGlow(
  width: number,
  height: number,
  spots: readonly TorchSpot[],
): Float32Array {
  const glow = new Float32Array(width * height);
  const r = Math.ceil(TORCH_REACH);
  for (const s of spots) {
    // La llama está en la cara del muro, medio tile hacia el suelo.
    const cx = (s.wall % width) + s.dx * 0.5;
    const cy = Math.floor(s.wall / width) + s.dy * 0.5;
    const x0 = Math.max(0, Math.floor(cx) - r);
    const y0 = Math.max(0, Math.floor(cy) - r);
    const x1 = Math.min(width - 1, Math.ceil(cx) + r);
    const y1 = Math.min(height - 1, Math.ceil(cy) + r);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d >= TORCH_REACH) continue;
        const k = 1 - d / TORCH_REACH;
        const g = k * k;
        const i = y * width + x;
        if (g > (glow[i] as number)) glow[i] = g;
      }
  }
  return glow;
}

/** Color de un tile con la luz de antorcha `glow` (0 a 1): más claro y más cálido (el rojo sube más que el azul). */
export function warmed(color: RGB, glow: number): RGB {
  if (glow <= 0) return color;
  const k = glow * TORCH_STRENGTH;
  return [color[0] * (1 + 1.2 * k), color[1] * (1 + 0.8 * k), color[2] * (1 + 0.25 * k)];
}
