/**
 * Muros delanteros bajos (solo dibujo): un muro que tapa suelo abierto, mirando desde la cámara, se dibuja bajo para que
 * se vea lo que hay detrás (los callejones de un tile entre muros de tierra quedaban escondidos). Depende del giro de
 * la cámara: al girar, cambian los muros que se bajan. Puro y probado.
 */
import { FLOOR_MAX, yawOf } from './cameraMath';

/**
 * Fracción de su altura con la que se dibuja un muro delantero (los muros miden 1,4 y la roca 2,24). Se bajan las dos
 * filas que tapan suelo abierto detrás (a 35° de elevación un bloque tapa 1,4 veces su altura por cada eje), a tres
 * cuartos de su altura: se ve mejor el callejón sin que el muro deje de parecer un muro.
 */
export const FRONT_WALL_FRACTION = 0.75;

/**
 * Hacia dónde queda «detrás» de un tile (lejos de la cámara) con este giro: un paso en x, uno en z (en tiles). La
 * cámara mira en diagonal, así que detrás son tres vecinos: (dx, 0), (0, dz) y (dx, dz).
 */
export function behindStep(rotation: number): { dx: number; dz: number } {
  const a = yawOf(rotation);
  // La cámara está hacia (sin a, cos a) del punto de mira; detrás es el sentido contrario.
  return { dx: Math.sin(a) > 0 ? -1 : 1, dz: Math.cos(a) > 0 ? -1 : 1 };
}

/**
 * Altura dibujada del tile `i`: la suya, salvo que sea un muro con suelo abierto detrás (en sus tres vecinos de detrás o a
 * dos tiles): entonces, `FRONT_WALL_FRACTION` de su altura. Con `rotation` negativo no se baja nada (primera persona).
 */
export function shownHeight(
  heights: (i: number) => number | undefined,
  width: number,
  height: number,
  i: number,
  rotation: number,
): number {
  const h = heights(i) ?? 0;
  // Giro negativo: sin recorte (primera persona).
  if (rotation < 0 || h < FLOOR_MAX) return h;
  const x = i % width;
  const z = Math.floor(i / width);
  const { dx, dz } = behindStep(rotation);
  const floorAt = (ox: number, oz: number) => {
    const bx = x + ox * dx;
    const bz = z + oz * dz;
    if (bx < 0 || bz < 0 || bx >= width || bz >= height) return false;
    const behind = heights(bz * width + bx);
    return behind !== undefined && behind < FLOOR_MAX;
  };
  for (let oz = 0; oz <= 2; oz++)
    for (let ox = 0; ox <= 2; ox++)
      if ((ox || oz) && floorAt(ox, oz)) return h * FRONT_WALL_FRACTION;
  return h;
}

/** Tiles cuya altura dibujada puede cambiar si cambian los de `changed`: ellos y los que tienen a 2 tiles o menos. */
export function withNeighbours(
  changed: readonly number[],
  width: number,
  height: number,
): number[] {
  const out = new Set<number>();
  for (const i of changed) {
    const x = i % width;
    const z = Math.floor(i / width);
    for (let oz = -2; oz <= 2; oz++)
      for (let ox = -2; ox <= 2; ox++) {
        const nx = x + ox;
        const nz = z + oz;
        if (nx >= 0 && nz >= 0 && nx < width && nz < height) out.add(nz * width + nx);
      }
  }
  return [...out].sort((a, b) => a - b);
}
