/**
 * Huesos de más de algunas criaturas de piezas, con su movimiento propio (puro y solo en función del tiempo):
 * - Ángel caído: alas que respiran, se estiran a ratos, baten al andar, se abren al pelear, se pliegan al dormir y
 *   aletean como locas en la mano; aureola que gira y flota; y él mismo flota un poco sobre el suelo.
 * - Verdugo: el hacha, girada desde la mano: se mece al estar quieto (y a ratos la hace girar), se echa atrás al andar,
 *   cuelga en la mano y cae al dormir o al ser derrotado.
 */
import type { LimbActivity, Turn } from './anim';

export const EXTRA_BONES = ['wingL', 'wingR', 'halo', 'prop'] as const;
export type ExtraBone = (typeof EXTRA_BONES)[number];

export interface ExtraTurn {
  /** Giro [x, y, z] en el punto de giro del hueso (mismo convenio que `LimbPose`). */
  rot: Turn;
  /** Subida del hueso, en fracción de la altura de la criatura. */
  lift: number;
}

export interface ExtraPose {
  bones: Partial<Record<ExtraBone, ExtraTurn>>;
  /** Cuánto flota todo el cuerpo, en fracción de su altura (0, en el suelo). */
  hover: number;
}

const smooth = (k: number) => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};

/** Pulso suave de 0 a 1 y vuelta que dura `len` s y se repite cada `every` s. */
function pulse(t: number, phase: number, every: number, len: number): number {
  const a = (((t + phase * 3.1) % every) + every) % every;
  if (a > len) return 0;
  return Math.sin((a / len) * Math.PI);
}

/**
 * Alas: `raise` sube las puntas (radianes) y `fold` las lleva hacia atrás, una contra otra. El ala izquierda es el
 * espejo de la derecha (z cambia de signo).
 */
function wings(raise: number, fold: number): Partial<Record<ExtraBone, ExtraTurn>> {
  return {
    wingL: { rot: [0, -fold, -raise], lift: 0 },
    wingR: { rot: [0, fold, raise], lift: 0 },
  };
}

function angel(t: number, phase: number, act: LimbActivity, moving: boolean): ExtraPose {
  let raise: number;
  let fold: number;
  let hover = 0.05 + 0.015 * Math.sin(t * 1.9 + phase);
  switch (act) {
    case 'sleep':
    case 'downed':
      raise = -0.35;
      fold = 0.55;
      hover = 0;
      break;
    case 'held':
      raise = 0.55 * Math.sin(t * 15 + phase);
      fold = -0.25;
      hover = 0;
      break;
    case 'fight':
      raise = 0.3 + 0.35 * Math.sin(t * 7 + phase);
      fold = -0.4;
      hover = 0.08 + 0.03 * Math.sin(t * 7 + phase);
      break;
    case 'cheer':
      raise = 0.25 + 0.45 * Math.sin(t * 9 + phase);
      fold = -0.3;
      break;
    default:
      if (moving || act === 'walk') {
        // Batidas cortas al andar: casi vuela.
        raise = 0.12 + 0.28 * Math.sin(t * 5 + phase);
        fold = 0.05;
        hover = 0.07 + 0.025 * Math.sin(t * 5 + phase + 1.2);
      } else {
        // Quieto: respira y, cada pocos segundos, se estira abriendo las alas del todo.
        const stretch = smooth(pulse(t, phase, 7.5, 1.6) * 1.4);
        raise = 0.07 * Math.sin(t * 1.3 + phase) + 0.55 * stretch;
        fold = 0.12 + 0.05 * Math.sin(t * 1.3 + phase) - 0.5 * stretch;
      }
  }
  return {
    bones: {
      ...wings(raise, fold),
      // La aureola rota da vueltas despacio y sube y baja sobre la cabeza.
      halo: { rot: [0, t * 0.9 + phase, 0], lift: 0.025 * Math.sin(t * 2.3 + phase) },
    },
    hover,
  };
}

function executioner(t: number, phase: number, act: LimbActivity, moving: boolean): ExtraPose {
  let rot: Turn;
  switch (act) {
    case 'sleep':
    case 'downed':
      // Se le cae el hacha de lado.
      rot = [1.1, 0, 0.3];
      break;
    case 'held':
      rot = [0.5 + 0.25 * Math.sin(t * 9 + phase), 0, 0];
      break;
    case 'fight':
      rot = [0, 0, 0];
      break;
    default:
      if (moving || act === 'walk') {
        // Andando: el hacha se echa atrás, pesada, y se bambolea con el paso.
        rot = [-0.55 + 0.08 * Math.sin(t * 10 + phase), 0, 0.1];
      } else {
        // Quieto: la mece despacio y, a ratos, la hace girar en la mano.
        const twirl = pulse(t, phase, 9, 1.1) > 0 ? ((((t + phase * 3.1) % 9) + 9) % 9) / 1.1 : 0;
        rot = [0.12 * Math.sin(t * 0.9 + phase), twirl > 0 ? smooth(twirl) * Math.PI * 2 : 0, 0];
      }
  }
  return { bones: { prop: { rot, lift: 0 } }, hover: 0 };
}

/** Movimiento de los huesos de más de `type`, o null si no tiene. */
export function extraPose(
  type: string,
  t: number,
  phase: number,
  act: LimbActivity,
  moving: boolean,
): ExtraPose | null {
  if (type === 'fallenAngel') return angel(t, phase, act, moving);
  if (type === 'executioner') return executioner(t, phase, act, moving);
  return null;
}
