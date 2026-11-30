/**
 * Animación de la piedra rodante (solo dibujo): sale del tile de la trampa y rueda en línea recta hasta chocar con el
 * muro, girando sobre sí misma. Puro y probado; `render/boulderView.ts` la dibuja.
 */

/** Una piedra en camino (en tiles, como el evento `boulderRolled`). */
export interface BoulderRoll {
  x: number;
  y: number;
  dx: number;
  dy: number;
  tiles: number;
  /** Segundo (reloj del cliente) en que salió. */
  born: number;
}

/** Tiles por segundo que recorre la piedra. */
export const BOULDER_SPEED = 9;
/** Radio de la piedra (en tiles). */
export const BOULDER_RADIUS = 0.36;
/** Segundos que se queda quieta contra el muro antes de desaparecer. */
export const BOULDER_LINGER = 0.4;

export interface BoulderPose {
  x: number;
  z: number;
  /** Giro acumulado sobre su eje (radianes): lo recorrido entre el radio. */
  spin: number;
  /** De 1 a 0 al final (para encogerla al desaparecer). */
  scale: number;
  done: boolean;
}

/** Dónde está la piedra `now` segundos (y si ya terminó). */
export function boulderPose(roll: BoulderRoll, now: number): BoulderPose {
  const t = Math.max(0, now - roll.born);
  const travel = roll.tiles / BOULDER_SPEED;
  const dist = Math.min(roll.tiles, t * BOULDER_SPEED);
  const fade = t <= travel ? 1 : Math.max(0, 1 - (t - travel) / BOULDER_LINGER);
  return {
    x: roll.x + roll.dx * dist,
    z: roll.y + roll.dy * dist,
    spin: dist / BOULDER_RADIUS,
    scale: fade,
    done: t > travel + BOULDER_LINGER,
  };
}
