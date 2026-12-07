/**
 * Nivel del Imp a la vista. Los Imps de más nivel trabajan más rápido (`imps.leveling.workPerLevel`) y ahora se ve:
 * el pico baja al ritmo de su trabajo de verdad (nivel y bofetada), cada golpe hace saltar más y suena algo más
 * fuerte, el Imp es un poco más grande y lleva a los pies aros dorados de veterano (uno en el nivel 5, dos en el 10 y
 * tres en el 15, el máximo, que además suelta motas doradas al trabajar). Puro y solo dibujo.
 */
import { WORK_STROKE_SPEED } from './anim';

/** Tope del ritmo del golpe (veces el normal): con la bofetada y el nivel máximo, que no sea un borrón. */
export const MAX_STROKE_RATE = 2.2;

/** Fase del golpe de trabajo de cada Imp: avanza con su ritmo de trabajo, no con el reloj. */
export class WorkStrokes {
  private readonly phases = new Map<number, number>();

  /**
   * Avanza el golpe del Imp `id` (que trabaja a `rate` veces el ritmo normal) `dt` segundos. Devuelve la fase (la `k`
   * de `limbPose`, caso `work`) y cuántas veces bajó el pico de lleno en este fotograma.
   */
  advance(id: number, rate: number, dt: number, phase0 = 0): { phase: number; strikes: number } {
    const from = this.phases.get(id) ?? phase0;
    const r = Math.max(0, Math.min(MAX_STROKE_RATE, rate));
    const to = from + WORK_STROKE_SPEED * r * Math.max(0, dt);
    this.phases.set(id, to);
    return { phase: to, strikes: strikesBetween(from, to) };
  }

  forget(id: number): void {
    this.phases.delete(id);
  }
}

/** Golpes de lleno (fase π/2 + 2πn) al pasar de `from` (sin incluir) a `to`. */
export function strikesBetween(from: number, to: number): number {
  if (!(to > from)) return 0;
  const n = (k: number) => Math.floor((k - Math.PI / 2) / (2 * Math.PI));
  return n(to) - n(from);
}

/** Aros de veterano a sus pies: 0 hasta el nivel 4, 1 desde el 5, 2 desde el 10 y 3 en el 15. */
export function veteranRings(level: number): number {
  return level >= 15 ? 3 : level >= 10 ? 2 : level >= 5 ? 1 : 0;
}

/** Tamaño del Imp según su nivel: un 1,2 % más por nivel (un 17 % más en el 15). */
export function impLevelScale(level: number): number {
  return 1 + 0.012 * Math.max(0, Math.min(15, level) - 1);
}

/** Cuánto saltan sus golpes (partículas y volumen): un 6 % más por nivel. */
export function impStrikeVigor(level: number): number {
  return 1 + 0.06 * Math.max(0, Math.min(15, level) - 1);
}

/** El maestro (nivel máximo) suelta motas doradas con cada golpe. */
export function goldenStrikes(level: number, maxLevel: number): boolean {
  return level >= maxLevel;
}
