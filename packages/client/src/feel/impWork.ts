import type { TaskKind } from '@dm/shared';
import type { RGB } from '../render/palette';
import { WORK_STROKE_SPEED } from './anim';
import type { Effect } from './effects';

/**
 * Imps que se ven trabajar: cada vez que el pico o el martillo baja de lleno (el mismo golpe que dibuja `limbPose`,
 * caso `work`), salta algo del sitio donde da. Excavando o minando: chispas y trozos de roca del muro. Reforzando o
 * con trampas: martillazo con polvo. Reclamando: polvo y destellos del color del dueño en el suelo. Y el oro va en un
 * saco que se balancea con cada paso. Solo dibujo.
 */

/** Golpes de trabajo que bajan entre `from` (sin incluir) y `to` (incluido) con la fase `phase` de sus brazos. */
export function workStrikesBetween(from: number, to: number, phase: number): number {
  if (to <= from) return 0;
  // Golpe cuando t·ritmo + fase = π/2 + 2πn.
  const n = (t: number) =>
    Math.floor((t * WORK_STROKE_SPEED + phase - Math.PI / 2) / (2 * Math.PI));
  return n(to) - n(from);
}

export type WorkKind = 'dig' | 'hammer' | 'claim';

/** Qué golpe da cada tarea (null: las que no se trabajan a golpes, como llevar cuerpos). */
export function workKindOf(task: TaskKind): WorkKind | null {
  switch (task) {
    case 'dig':
      return 'dig';
    case 'reinforce':
    case 'buildTrap':
    case 'repairTrap':
      return 'hammer';
    case 'claim':
      return 'claim';
    default:
      return null;
  }
}

export interface WorkCue {
  kind: WorkKind;
  /** Punto del golpe, en el mundo (x, z en tiles; y, altura). */
  x: number;
  y: number;
  z: number;
  /** Color del dueño (destellos al reclamar). */
  color: RGB;
  /** ¿Suena? Solo los Imps propios, para no llenar el aire de golpes. */
  audible: boolean;
  /** Fuerza del golpe según el nivel del Imp (feel/impLevel.ts, `impStrikeVigor`): más partículas y más fuerte. */
  vigor?: number;
  /** El maestro (nivel máximo) suelta además motas doradas. */
  golden?: boolean;
}

/** Altura del golpe en un muro (a media altura del Imp) y en el suelo. */
const WALL_HIT_Y = 0.45;
const FLOOR_HIT_Y = 0.12;

/**
 * Dónde da el golpe: en un muro (excavar, reforzar), en su cara más cercana al Imp, a media altura; en el suelo
 * (reclamar, trampas), en el centro del tile o, si el Imp está en él, a sus pies algo por delante.
 */
export function workHitPoint(
  task: TaskKind,
  impX: number,
  impY: number,
  tile: number,
  width: number,
): { x: number; y: number; z: number } {
  const cx = (tile % width) + 0.5;
  const cz = Math.floor(tile / width) + 0.5;
  const onWall = task === 'dig' || task === 'reinforce';
  if (!onWall) {
    // Suelo: entre el Imp y el centro del tile, más cerca del centro.
    return { x: cx + (impX - cx) * 0.3, y: FLOOR_HIT_Y, z: cz + (impY - cz) * 0.3 };
  }
  // Cara del muro hacia el Imp: el centro del tile movido medio tile hacia él (por el lado que más se acerca).
  const dx = impX - cx;
  const dz = impY - cz;
  const face =
    Math.abs(dx) >= Math.abs(dz)
      ? { x: cx + Math.sign(dx || 1) * 0.5, z: cz + Math.max(-0.4, Math.min(0.4, dz)) }
      : { x: cx + Math.max(-0.4, Math.min(0.4, dx)), z: cz + Math.sign(dz) * 0.5 };
  return { x: face.x, y: WALL_HIT_Y, z: face.z };
}

const SPARK: RGB = [1, 0.78, 0.32];
const ROCK: RGB = [0.36, 0.31, 0.28];
const DUST: RGB = [0.62, 0.57, 0.5];
const MASTER_GOLD: RGB = [1, 0.84, 0.35];

/** Partículas y sonido de un golpe de trabajo. */
export function workCueEffects(cue: WorkCue): Effect[] {
  const { x, y, z } = cue;
  const v = Math.max(1, Math.min(2, cue.vigor ?? 1));
  const burst = (color: RGB, count: number, speed: number, up: number, size: number): Effect => ({
    type: 'burst',
    x,
    y,
    z,
    color,
    count: Math.round(count * v),
    speed: speed * Math.sqrt(v),
    up,
    size,
  });
  const out: Effect[] = [];
  const volume = 0.3 * Math.min(1.5, Math.sqrt(v));
  switch (cue.kind) {
    case 'dig':
      out.push(burst(SPARK, 7, 2.6, 1.8, 0.06), burst(ROCK, 4, 1.2, 1.4, 0.09));
      if (cue.audible) out.push({ type: 'sound', sound: 'pick', volume });
      break;
    case 'hammer':
      out.push(burst(DUST, 7, 1, 0.8, 0.13), burst(ROCK, 3, 1, 1.2, 0.07));
      if (cue.audible) out.push({ type: 'sound', sound: 'hammer', volume });
      break;
    case 'claim':
      out.push(burst(DUST, 4, 0.7, 0.6, 0.09), burst(cue.color, 4, 0.8, 1.5, 0.06));
      break;
  }
  if (cue.golden) out.push(burst(MASTER_GOLD, 3, 0.6, 2.2, 0.05));
  return out;
}

/**
 * Balanceo del saco de oro (radianes): andando, va y viene a cada paso algo retrasado respecto al bote del Imp (su
 * `stride` y su fase); quieto, apenas se mece. Devuelve el giro hacia delante (x) y de lado (z).
 */
export function sackSwing(
  t: number,
  phase: number,
  moving: boolean,
  stride: number,
): { x: number; z: number } {
  if (!moving) return { x: 0.05 * Math.sin(t * 2 + phase), z: 0.04 * Math.sin(t * 1.3 + phase) };
  const k = t * stride + phase - 0.9;
  return { x: 0.18 * Math.sin(k), z: 0.28 * Math.sin(k * 0.5) };
}

/** Tamaño del saco según el oro que lleva (de casi vacío a lleno). */
export function sackScale(carry: number, carryMax: number): number {
  const f = carryMax > 0 ? Math.max(0, Math.min(1, carry / carryMax)) : 1;
  return 0.65 + 0.45 * Math.sqrt(f);
}
