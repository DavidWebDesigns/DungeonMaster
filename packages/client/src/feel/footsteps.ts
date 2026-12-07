/**
 * Pisadas: el paso de cada criatura avanza con lo que de verdad anda (la distancia recorrida), no con el reloj, así que
 * los pies no patinan aunque vaya más lenta (pegamento, ánimo, holgazanería) o la partida vaya más rápida; al girar
 * en el sitio da pasitos en vez de pivotar sobre los pies quietos. Cada vez que un pie se apoya sale una nubecita del
 * suelo que pisa (tierra, piedra, agua o lava) y suena. Puro y solo dibujo.
 */
import type { RGB } from '../render/palette';
import type { Effect } from './effects';

/** Ritmo del paso al andar a su velocidad normal (radianes por segundo, el mismo de `limbPose`). */
export const CREATURE_STRIDE = 10;
export const IMP_STRIDE = 14;
/** Tope del ritmo (rad/s): con la partida a ×4 los pies irían a toda pastilla; por encima, mejor un poco de patinazo. */
export const MAX_STRIDE_RATE = 26;
/** Pasitos al girar en el sitio: radianes de paso por radián girado (un cuarto de vuelta, un paso y medio). */
export const TURN_STEP = 3;
/** Más de esto en un fotograma no es andar (la soltó la mano, la teletransportó un hechizo...): no da pasos. */
const JUMP_TILES = 1.5;
/** Cuánto sigue moviendo los pies después del último avance (para no titilar entre fotogramas). */
const SETTLE_SECONDS = 0.15;

/** Radianes de paso por tile andado, para que a su velocidad normal lleve el ritmo de siempre. */
export function radiansPerTile(stride: number, speed: number): number {
  return speed > 0 ? stride / speed : 0;
}

export type Foot = 'L' | 'R';

/**
 * Pies que se apoyan al pasar la fase de `from` a `to` (sin incluir `from`). Con las piernas de `limbPose`
 * (`legL = −0,55·sin w`), el izquierdo llega delante y pisa en w = π/2 + 2πk y el derecho en w = 3π/2 + 2πk.
 */
/** Ningún pie: compartido (es lo de casi todos los fotogramas). */
const NO_FEET: readonly Foot[] = Object.freeze([]);

export function footfallsBetween(from: number, to: number): readonly Foot[] {
  if (!(to > from)) return NO_FEET;
  const k = (w: number) => Math.floor((w - Math.PI / 2) / Math.PI);
  const out: Foot[] = [];
  for (let n = k(from) + 1; n <= k(to); n++) out.push(n % 2 === 0 ? 'L' : 'R');
  return out.length > 0 ? out : NO_FEET;
}

export interface StepResult {
  /** Fase del paso (w de `limbPose`). */
  phase: number;
  /** ¿Mueve los pies? (andando o girando en el sitio). */
  stepping: boolean;
  /** Pies que se apoyan en este fotograma (casi siempre ninguno: la lista vacía compartida). */
  feet: readonly Foot[];
}

interface Cycle {
  phase: number;
  heading: number | null;
  x: number;
  z: number;
  lastStep: number;
}

/** Diferencia de ángulos en (−π, π]. */
function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** La fase del paso de cada unidad (criaturas e Imps con claves distintas). */
export class WalkCycles {
  private readonly cycles = new Map<string, Cycle>();

  /**
   * Avanza el paso de `key`, que ahora está en (`x`, `z`) mirando a `heading`, en este fotograma de `dt` segundos.
   * `perTile` sale de `radiansPerTile`. `phase0` separa a unas de otras la primera vez.
   */
  advance(
    key: string,
    x: number,
    z: number,
    heading: number,
    perTile: number,
    dt: number,
    now: number,
    phase0 = 0,
  ): StepResult {
    let c = this.cycles.get(key);
    if (!c) {
      c = { phase: phase0, heading: null, x, z, lastStep: -Infinity };
      this.cycles.set(key, c);
    }
    const dist = Math.hypot(x - c.x, z - c.z);
    c.x = x;
    c.z = z;
    let add = 0;
    if (dist > 1e-5 && dist < JUMP_TILES) add = dist * perTile;
    else if (c.heading !== null && dist < JUMP_TILES)
      add = Math.abs(angleDelta(c.heading, heading)) * TURN_STEP;
    c.heading = heading;
    if (dt > 0) add = Math.min(add, MAX_STRIDE_RATE * dt);
    else add = 0;
    const from = c.phase;
    if (add > 1e-6) {
      c.phase += add;
      c.lastStep = now;
    }
    const stepping = now - c.lastStep <= SETTLE_SECONDS;
    if (!stepping) {
      // Parada: termina el paso con los dos pies en el suelo (el más cercano de 0 o π), sin saltar.
      const rest = Math.round(c.phase / Math.PI) * Math.PI;
      c.phase += (rest - c.phase) * Math.min(1, dt * 10);
    }
    return { phase: c.phase, stepping, feet: footfallsBetween(from, c.phase) };
  }

  /** Olvida una que ya no existe. */
  forget(key: string): void {
    this.cycles.delete(key);
  }
}

/** Lo que se pisa: suelo de tierra (sin reclamar), de piedra (reclamado, salas), agua o lava. */
export type FloorKind = 'dirt' | 'stone' | 'water' | 'lava';

/** Qué suelo es cada terreno (por su id de /data/mvp/terrain.json); lo que no se pisa cuenta como tierra. */
export function floorKindOf(terrainId: string): FloorKind {
  switch (terrainId) {
    case 'claimedFloor':
      return 'stone';
    case 'water':
      return 'water';
    case 'lava':
      return 'lava';
    default:
      return 'dirt';
  }
}

/**
 * Dónde se apoya el pie (x, z del mundo): al lado de su cadera (`hip`, tiles a la derecha o izquierda del centro) y
 * algo por delante (`reach`), girado con `heading` (como `rotation.y` del modelo: delante es (sin h, cos h)).
 */
export function footPoint(
  x: number,
  z: number,
  heading: number,
  foot: Foot,
  hip: number,
  reach: number,
): { x: number; z: number } {
  const side = foot === 'L' ? -1 : 1;
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  return { x: x + side * hip * c + reach * s, z: z - side * hip * s + reach * c };
}

export interface StepCue {
  x: number;
  z: number;
  floor: FloorKind;
  /** Tamaño de quien pisa (su radio en tiles): las grandes levantan más polvo y suenan más grave. */
  size: number;
  /** ¿Suena? (las propias y la poseída; las demás solo levantan polvo). */
  audible: boolean;
  /** La poseída: se oye más fuerte, son sus propios pasos. */
  loud: boolean;
}

const DIRT: RGB = [0.55, 0.46, 0.36];
const STONE: RGB = [0.6, 0.58, 0.54];
const WATER: RGB = [0.55, 0.72, 0.9];
const EMBER: RGB = [1, 0.45, 0.12];

/** Partículas y sonido de una pisada. */
export function stepCueEffects(cue: StepCue): Effect[] {
  const k = Math.max(0.5, Math.min(2.5, cue.size / 0.25));
  const burst = (color: RGB, count: number, speed: number, up: number, size: number): Effect => ({
    type: 'burst',
    x: cue.x,
    y: 0.12,
    z: cue.z,
    color,
    count,
    speed,
    up,
    size,
  });
  const out: Effect[] = [];
  switch (cue.floor) {
    case 'dirt':
      out.push(burst(DIRT, k > 1.4 ? 4 : 3, 0.5 * k, 0.55, 0.09 * k));
      break;
    case 'stone':
      out.push(burst(STONE, k > 1.4 ? 3 : 2, 0.4 * k, 0.4, 0.07 * k));
      break;
    case 'water':
      out.push(burst(WATER, 4, 0.6 * k, 1.4, 0.05 * k));
      break;
    case 'lava':
      out.push(burst(EMBER, 3, 0.5 * k, 1.6, 0.04 * k));
      break;
  }
  if (cue.audible) {
    const sound = cue.floor === 'water' ? 'splash' : cue.floor === 'stone' ? 'stepStone' : 'step';
    const base = cue.loud ? 0.5 : 0.16;
    out.push({ type: 'sound', sound, volume: Math.min(0.7, base * (0.7 + 0.3 * k)) });
  }
  return out;
}
