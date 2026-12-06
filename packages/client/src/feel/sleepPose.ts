import type { AttackPose } from './attackAnim';

/**
 * Dormir en la cama de la Guarida: la criatura se tumba boca arriba sobre su cama, con la cabeza hacia la cabecera,
 * respira hondo, ladea la cabeza y ronca de vez en cuando. Solo dibujo; la simulación sigue igual.
 */

/** Altura de la cama (sobre su base) en los muebles de Blender de la Guarida; el jergón del suelo es más bajo. */
export const BED_TOP = 0.235;
export const MAT_TOP = 0.08;

/** Segundos entre un ronquido y el siguiente (cada criatura con su desfase). */
export const SNORE_PERIOD = 3.6;

/** Una cama: el centro, hacia dónde queda la cabecera (como `rotation.y`: (sin, cos) en x, z) y su altura. */
export interface BedSpot {
  x: number;
  z: number;
  /** Ángulo de la cabecera. */
  head: number;
  top: number;
}

/**
 * Hacia dónde debe «mirar» (`heading`) una criatura tumbada boca arriba para tener la cabeza en la cabecera: al
 * echarse hacia atrás (inclinación −π/2) la cabeza queda a su espalda, así que mira al lado contrario.
 */
export function lyingHeading(head: number): number {
  return head + Math.PI;
}

/**
 * Postura tumbada boca arriba en el instante `t`: el cuerpo echado hacia atrás del todo, el pecho que sube y baja
 * despacio, la cabeza algo ladeada (y que cambia de lado muy de vez en cuando), brazos sueltos a los lados y pies
 * algo abiertos. `lift` sube o baja el cuerpo (en fracciones de su altura) para que quede encima de la cama.
 */
export function lyingPose(t: number, phase: number, lift: number): AttackPose {
  const breath = Math.sin(t * 1.1 + phase);
  // Cambia de lado la cabeza cada mucho, suave.
  const side = Math.tanh(3 * Math.sin(t * 0.07 + phase * 2.3));
  return {
    limbs: {
      head: [0.1 + 0.04 * breath, 0.45 * side, 0.1 * side],
      armL: [0.1, 0, -0.22 - 0.03 * breath],
      armR: [0.1, 0, 0.22 + 0.03 * breath],
      legL: [0, 0, -0.12],
      legR: [0, 0, 0.12],
    },
    lean: -Math.PI / 2,
    roll: 0,
    yaw: 0,
    // Tumbada, el ancho del cuerpo apunta arriba: el pecho se hincha en x.
    sx: 1 + 0.04 * breath,
    sy: 1,
    lift,
    lunge: 0,
  };
}

/**
 * Cuánto hay que subir (o bajar) el centro del cuerpo, en fracciones de su altura `height`, para tumbarlo sobre una
 * cama de altura `top` con un grosor de cuerpo `2·radius`, si de pie su centro está a `standY`.
 */
export function lyingLift(top: number, radius: number, standY: number, height: number): number {
  return (top + radius - standY) / height;
}

/** Ronquidos que empiezan entre `from` (sin incluir) y `to` (incluido), con el desfase `phase` (segundos). */
export function snoresBetween(from: number, to: number, phase: number): number {
  if (to <= from) return 0;
  return Math.floor((to + phase) / SNORE_PERIOD) - Math.floor((from + phase) / SNORE_PERIOD);
}
