import type { LimbPose, Turn } from './anim';
import { mixPose, type AttackPose } from './attackAnim';

/**
 * Gestos de reposo: una criatura quieta, cada pocos segundos, hace uno de sus 2 o 3 gestos propios (el Troll se rasca
 * la cabeza o la barriga y bosteza, el Brujo mira su bastón, la Torturadora chasca el látigo…). Puros y solo en función
 * del tiempo: cada criatura (por su id) tiene su propio calendario, sin guardar nada. Solo dibujo.
 *
 * Convenios de las articulaciones (los de `limbPose`): en x, negativo lleva el brazo o el pie hacia delante (−π/2, en
 * horizontal; −π, arriba); en z, positivo abre el brazo derecho y negativo el izquierdo.
 */

export type Gesture =
  | 'scratchHead'
  | 'scratchBelly'
  | 'yawn'
  | 'stretch'
  | 'lookAround'
  | 'lookWeapon'
  | 'flourish'
  | 'flex'
  | 'stomp'
  | 'sniff'
  | 'cackle';

/** Lo que cambia un gesto sobre la postura de reposo (lo que no dice, se queda como estaba). */
interface GestureFrame {
  head?: Turn;
  armL?: Turn;
  armR?: Turn;
  legL?: Turn;
  legR?: Turn;
  lean?: number;
  roll?: number;
  sx?: number;
  sy?: number;
  lift?: number;
}

/** Duración de cada gesto (segundos). */
export const GESTURE_SECONDS: Readonly<Record<Gesture, number>> = {
  scratchHead: 2.2,
  scratchBelly: 2,
  yawn: 2.4,
  stretch: 2.2,
  lookAround: 2.6,
  lookWeapon: 2.2,
  flourish: 1.6,
  flex: 1.8,
  stomp: 1.4,
  sniff: 1.8,
  cackle: 2,
};

/** Cada gesto en `u` (0 a 1 a lo largo del gesto) y `t` (segundos, para lo que tiembla o se repite). */
const FRAMES: Readonly<Record<Gesture, (u: number, t: number) => GestureFrame>> = {
  // Brazo derecho a la cabeza (por delante, cerrado hacia dentro) y rasca rápido, ladeando la cabeza hacia la mano.
  scratchHead: (_u, t) => ({
    armR: [-2.5 + 0.15 * Math.sin(t * 22), 0, -0.5],
    head: [0.15, 0, -0.25],
  }),
  // Mano a la barriga, en círculos, mirando hacia abajo.
  scratchBelly: (_u, t) => ({
    armR: [-0.9 + 0.12 * Math.sin(t * 16), 0, -0.35 + 0.1 * Math.cos(t * 16)],
    head: [0.35, 0, 0],
    lean: -0.05,
  }),
  // Echa la cabeza atrás, abre los brazos y se estira hacia arriba.
  yawn: (u) => {
    const k = Math.sin(u * Math.PI);
    return {
      head: [-0.5 * k, 0, 0],
      armL: [-0.4 * k, 0, -0.6 * k],
      armR: [-0.4 * k, 0, 0.6 * k],
      lean: -0.12 * k,
      sy: 1 + 0.05 * k,
    };
  },
  // Los dos brazos arriba, de puntillas, y vuelve.
  stretch: (u) => {
    const k = Math.sin(u * Math.PI);
    return {
      armL: [-3 * k, 0, -0.2],
      armR: [-3 * k, 0, 0.2],
      head: [-0.2 * k, 0, 0],
      sy: 1 + 0.07 * k,
      lift: 0.02 * k,
    };
  },
  // Gira la cabeza a un lado, luego al otro, con el cuerpo algo.
  lookAround: (u) => {
    const side = Math.sin(u * Math.PI * 2);
    return { head: [0, 0.9 * side, 0], roll: 0.04 * side };
  },
  // Levanta el arma (mano derecha) delante y la mira de cerca, girándola.
  lookWeapon: (u, t) => {
    const k = Math.sin(u * Math.PI);
    return {
      armR: [-1.4 * k, 0.5 * Math.sin(t * 2.5) * k, -0.35 * k],
      head: [0.3 * k, -0.35 * k, 0],
    };
  },
  // Molinete con el arma (o el látigo): arriba, vuelta rápida y golpe seco al final.
  flourish: (u) => {
    const swing =
      u < 0.7 ? -2.8 * Math.sin((u / 0.7) * Math.PI) : -0.6 * Math.sin(((u - 0.7) / 0.3) * Math.PI);
    return {
      armR: [swing, 0, 0.3],
      lean: u > 0.7 ? 0.1 * Math.sin(((u - 0.7) / 0.3) * Math.PI) : 0,
    };
  },
  // Saca bola: brazos abiertos y doblados hacia arriba, pecho fuera.
  flex: (u) => {
    const k = Math.sin(u * Math.PI);
    return {
      armL: [-1.6 * k, 0, -1.1 * k],
      armR: [-1.6 * k, 0, 1.1 * k],
      lean: -0.1 * k,
      sx: 1 + 0.06 * k,
    };
  },
  // Pisotón: levanta el pie derecho y lo deja caer.
  stomp: (u) => {
    const up = u < 0.6 ? Math.sin((u / 0.6) * (Math.PI / 2)) : 1 - (u - 0.6) / 0.4;
    const land = u > 0.6 && u < 0.75 ? Math.sin(((u - 0.6) / 0.15) * Math.PI) : 0;
    return { legR: [-0.9 * up, 0, 0.1], sy: 1 - 0.05 * land, roll: -0.06 * up };
  },
  // Olfatea: el morro abajo y adelante, a golpecitos.
  sniff: (u, t) => {
    const k = Math.sin(u * Math.PI);
    return {
      lean: 0.25 * k,
      head: [(0.35 + 0.08 * Math.sin(t * 20)) * k, 0.3 * Math.sin(t * 3) * k, 0],
    };
  },
  // Risa: cabeza atrás y hombros que tiemblan.
  cackle: (u, t) => {
    const k = Math.sin(u * Math.PI);
    const shake = Math.sin(t * 24);
    return {
      head: [-0.35 * k, 0, 0.05 * shake * k],
      armL: [-0.5 * k, 0, -0.2 - 0.08 * shake * k],
      armR: [-0.5 * k, 0, 0.2 + 0.08 * shake * k],
      sy: 1 + 0.025 * shake * k,
      lean: -0.08 * k,
    };
  },
};

/** Los gestos de cada criatura (2 o 3). Las que no están, los de `DEFAULT_GESTURES`. */
export const CREATURE_GESTURES: Readonly<Record<string, readonly Gesture[]>> = {
  goblin: ['lookAround', 'scratchHead', 'stomp'],
  troll: ['scratchHead', 'scratchBelly', 'yawn'],
  warlock: ['lookWeapon', 'stretch', 'lookAround'],
  bileDemon: ['scratchBelly', 'yawn', 'stomp'],
  executioner: ['lookWeapon', 'flex', 'stomp'],
  torturer: ['flourish', 'lookWeapon', 'stretch'],
  salamander: ['sniff', 'lookAround', 'stomp'],
  skeleton: ['lookAround', 'flex', 'stretch'],
  witch: ['cackle', 'lookWeapon', 'scratchHead'],
  vampire: ['lookAround', 'stretch', 'flourish'],
  darkKnight: ['lookWeapon', 'flex', 'stomp'],
  fallenAngel: ['stretch', 'lookAround', 'lookWeapon'],
  bandit: ['lookAround', 'lookWeapon', 'scratchHead'],
  banditArcher: ['lookAround', 'stretch', 'lookWeapon'],
  assassin: ['lookWeapon', 'lookAround', 'flourish'],
  ghost: ['lookAround', 'cackle', 'stretch'],
};
export const DEFAULT_GESTURES: readonly Gesture[] = ['lookAround', 'stretch'];

export function gesturesOf(type: string): readonly Gesture[] {
  return CREATURE_GESTURES[type] ?? DEFAULT_GESTURES;
}

/** Cada cuántos segundos puede empezar un gesto; en algunos huecos no hace nada (`GESTURE_CHANCE`). */
export const GESTURE_SLOT_SECONDS = 7;
export const GESTURE_CHANCE = 0.7;

/** Entero pseudoaleatorio (sin estado) de dos enteros: el mismo id y el mismo hueco dan siempre lo mismo. */
function mix(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}

/** El gesto en curso de la criatura `id` (de tipo `type`) en el instante `t`, o null: cuál y por dónde va (0 a 1). */
export function gestureAt(
  type: string,
  id: number,
  t: number,
): { gesture: Gesture; u: number } | null {
  if (t < 0) return null;
  const slot = Math.floor(t / GESTURE_SLOT_SECONDS);
  const h = mix(id, slot);
  if ((h % 1000) / 1000 >= GESTURE_CHANCE) return null;
  const list = gesturesOf(type);
  const gesture = list[(h >>> 10) % list.length]!;
  const dur = GESTURE_SECONDS[gesture];
  // Empieza en un momento al azar del hueco, sin salirse de él.
  const start =
    slot * GESTURE_SLOT_SECONDS + (((h >>> 20) % 1000) / 1000) * (GESTURE_SLOT_SECONDS - dur);
  const u = (t - start) / dur;
  return u >= 0 && u < 1 ? { gesture, u } : null;
}

/** Entrada y salida suaves del gesto (0 al empezar y al acabar, 1 en medio). */
export function gestureEnvelope(u: number): number {
  const k = Math.max(0, Math.min(1, Math.min(u, 1 - u) / 0.18));
  return k * k * (3 - 2 * k);
}

/** La postura de reposo `rest` con el gesto en curso mezclado encima (o tal cual si no hace ninguno). */
export function withGesture(rest: AttackPose, type: string, id: number, t: number): AttackPose {
  const g = gestureAt(type, id, t);
  if (!g) return rest;
  const f = FRAMES[g.gesture](g.u, t);
  const limbs: LimbPose = {
    head: f.head ?? rest.limbs.head,
    armL: f.armL ?? rest.limbs.armL,
    armR: f.armR ?? rest.limbs.armR,
    legL: f.legL ?? rest.limbs.legL,
    legR: f.legR ?? rest.limbs.legR,
  };
  const target: AttackPose = {
    ...rest,
    limbs,
    lean: f.lean ?? rest.lean,
    roll: f.roll ?? rest.roll,
    sx: f.sx ?? rest.sx,
    sy: f.sy ?? rest.sy,
    lift: f.lift ?? rest.lift,
  };
  return mixPose(rest, target, gestureEnvelope(g.u));
}
