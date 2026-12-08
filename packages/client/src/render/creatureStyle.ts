/**
 * Aspecto de cada criatura (placeholders por rol, sin modelos 3D todavía): color, tamaño, icono de ánimo
 * y barra de vida. Puro y probado.
 */
import type { Creature, Imp, TaskKind } from '@dm/shared';
import { playerColor, type RGB } from './palette';
import { UNIT_SCALE } from './scale';

export interface CreatureLook {
  color: RGB;
  radius: number;
  height: number;
}

/** Placeholders por tipo (colores algo apagados, de mazmorra). El Imp mide 0,22 de ancho; las criaturas son más grandes cuanto más fuertes. */
export const CREATURE_LOOKS: Readonly<Record<string, CreatureLook>> = {
  goblin: { color: [0.38, 0.6, 0.27], radius: 0.17 * UNIT_SCALE, height: 0.62 * UNIT_SCALE },
  troll: { color: [0.55, 0.55, 0.62], radius: 0.26 * UNIT_SCALE, height: 0.9 * UNIT_SCALE },
  warlock: { color: [0.46, 0.33, 0.78], radius: 0.18 * UNIT_SCALE, height: 0.8 * UNIT_SCALE },
  bileDemon: { color: [0.56, 0.6, 0.24], radius: 0.36 * UNIT_SCALE, height: 1.05 * UNIT_SCALE },
  executioner: { color: [0.25, 0.22, 0.28], radius: 0.3 * UNIT_SCALE, height: 0.95 * UNIT_SCALE },
  torturer: { color: [0.68, 0.3, 0.45], radius: 0.18 * UNIT_SCALE, height: 0.7 * UNIT_SCALE },
  salamander: { color: [0.88, 0.42, 0.14], radius: 0.2 * UNIT_SCALE, height: 0.6 * UNIT_SCALE },
  skeleton: { color: [0.88, 0.86, 0.78], radius: 0.17 * UNIT_SCALE, height: 0.85 * UNIT_SCALE },
  witch: { color: [0.45, 0.2, 0.6], radius: 0.17 * UNIT_SCALE, height: 0.78 * UNIT_SCALE },
  vampire: { color: [0.5, 0.08, 0.15], radius: 0.19 * UNIT_SCALE, height: 0.9 * UNIT_SCALE },
  darkKnight: { color: [0.2, 0.22, 0.3], radius: 0.3 * UNIT_SCALE, height: 1.0 * UNIT_SCALE },
  bandit: { color: [0.52, 0.35, 0.2], radius: 0.17 * UNIT_SCALE, height: 0.72 * UNIT_SCALE },
  banditArcher: { color: [0.42, 0.45, 0.25], radius: 0.17 * UNIT_SCALE, height: 0.74 * UNIT_SCALE },
  assassin: { color: [0.16, 0.12, 0.22], radius: 0.19 * UNIT_SCALE, height: 0.95 * UNIT_SCALE },
  fallenAngel: { color: [0.75, 0.72, 0.85], radius: 0.24 * UNIT_SCALE, height: 1.15 * UNIT_SCALE },
  ghost: { color: [0.62, 0.72, 0.84], radius: 0.18 * UNIT_SCALE, height: 0.92 * UNIT_SCALE },
};

const FALLBACK: CreatureLook = {
  color: [0.9, 0.9, 0.9],
  radius: 0.2 * UNIT_SCALE,
  height: 0.6 * UNIT_SCALE,
};

export const lookOf = (type: string): CreatureLook => CREATURE_LOOKS[type] ?? FALLBACK;

export interface MoodIcon {
  /** Texto corto para la lista (también sirve de leyenda). */
  glyph: string;
  color: RGB;
  /** Si se dibuja una bolita sobre la cabeza (en Neutral no, para no llenar la pantalla). */
  showOverHead: boolean;
}

export const MOOD_ICONS: Readonly<Record<string, MoodIcon>> = {
  radiant: { glyph: '★', color: [1, 0.85, 0.2], showOverHead: true },
  happy: { glyph: '☺', color: [0.4, 0.9, 0.4], showOverHead: true },
  neutral: { glyph: '●', color: [0.75, 0.75, 0.75], showOverHead: false },
  unhappy: { glyph: '☹', color: [1, 0.85, 0.3], showOverHead: true },
  angry: { glyph: '☠', color: [1, 0.5, 0.15], showOverHead: true },
  furious: { glyph: '⚡', color: [1, 0.15, 0.15], showOverHead: true },
};

export const moodIconOf = (band: string): MoodIcon =>
  MOOD_ICONS[band] ?? (MOOD_ICONS['neutral'] as MoodIcon);

/**
 * Si se dibuja la bolita de ánimo sobre la cabeza: solo en las criaturas propias. En las enemigas la bolita verde de
 * «contenta» se confundía con las propias (y su ánimo no es asunto tuyo).
 */
export function showsMoodOverHead(band: string, owner: number, localPlayer: number): boolean {
  return owner === localPlayer && moodIconOf(band).showOverHead;
}

export interface MoodCloud {
  color: RGB;
  /** Escala de la bolita: las nubes son anchas y bajas. */
  scale: { x: number; y: number };
}

/**
 * Cómo se ve la marca de ánimo sobre la cabeza. Enfadada: nube de tormenta gris oscura; furiosa: la nube relampaguea
 * (alterna con un destello amarillo). Los demás ánimos son la bolita de siempre. `timeSeconds` es solo de dibujo.
 */
export function moodCloudOf(band: string, timeSeconds: number): MoodCloud {
  const icon = moodIconOf(band);
  if (band === 'angry') return { color: [0.35, 0.33, 0.4], scale: { x: 1.9, y: 1 } };
  if (band === 'furious') {
    // Destello de unos 0,15 s cada 0,9 s.
    const flash = timeSeconds % 0.9 < 0.15;
    return flash
      ? { color: [1, 0.95, 0.35], scale: { x: 2.2, y: 1.2 } }
      : { color: [0.22, 0.2, 0.28], scale: { x: 2.2, y: 1.2 } };
  }
  return { color: icon.color, scale: CALM_SCALE };
}

/** Fracción de vida de 0 a 1. */
export function hpFraction(c: Pick<Creature, 'hp'>, maxHp: number): number {
  return maxHp > 0 ? Math.max(0, Math.min(1, c.hp / maxHp)) : 0;
}

/** Color de la barra de vida: verde, amarillo o rojo según lo que quede. */
export function hpColor(fraction: number): RGB {
  if (fraction > 0.6) return [0.3, 0.85, 0.3];
  if (fraction > 0.25) return [0.95, 0.8, 0.2];
  return [0.9, 0.2, 0.2];
}

/** Lo que está haciendo la criatura, en palabras para la lista. */
export function activityLabel(
  c: Pick<Creature, 'held' | 'goal' | 'mode'> & { downedUntil?: number },
): string {
  if (c.held) return 'En tu mano';
  if ((c.downedUntil ?? 0) > 0) return 'Derrotada y aturdida';
  switch (c.goal) {
    case 'portal':
      return c.mode === 'acting' ? 'Junto al Portal' : 'Va al Portal';
    case 'hatchery':
      return 'Va a comer';
    case 'bed':
      return c.mode === 'acting' ? 'Durmiendo' : 'Va a su cama';
    case 'treasury':
      return 'Va a cobrar';
    case 'training':
      return c.mode === 'acting' ? 'Entrenando' : 'Va a entrenar';
    case 'piglet':
      return 'Va a por comida';
    case 'research':
      return c.mode === 'acting' ? 'Investigando' : 'Va a investigar';
    case 'pray':
      return c.mode === 'acting' ? 'Rezando' : 'Va al Templo';
    case 'casino':
      return c.mode === 'acting' ? 'En el Casino' : 'Va al Casino';
    case 'wander':
      return 'Paseando';
    default:
      return 'Descansando';
  }
}

/** Tarea de un Imp para la lista: el tipo de tarea, o `mine` si excava una veta de oro. */
export type ImpTaskKind = TaskKind | 'mine';

/** Qué hace un Imp con cada tarea: trabajándola y yendo hacia ella. */
const IMP_TASK_LABELS: Readonly<Record<ImpTaskKind, readonly [string, string]>> = {
  dig: ['Excavando', 'Va a excavar'],
  mine: ['Minando oro', 'Va a minar oro'],
  claim: ['Reclamando suelo', 'Va a reclamar suelo'],
  reinforce: ['Reforzando un muro', 'Va a reforzar un muro'],
  buildTrap: ['Construyendo', 'Va a construir'],
  repairTrap: ['Reparando', 'Va a reparar'],
  rescue: ['Recoge a una criatura derrotada', 'Va a por una criatura derrotada'],
  bury: ['Recoge un cadáver', 'Va a por un cadáver'],
};

/**
 * Lo que hace un Imp, en palabras para la lista y la tarjeta al pasar el cursor. Con `task` (la tarea que tiene
 * reservada) dice cuál es; sin ella, solo si trabaja.
 */
export function impActivityLabel(
  imp: Pick<Imp, 'held' | 'goal' | 'mode' | 'loafUntil' | 'carry'> &
    Partial<Pick<Imp, 'carryKind'>>,
  tick: number,
  task?: ImpTaskKind,
): string {
  if (imp.held) return 'En tu mano';
  if (imp.loafUntil > tick) return 'Holgazaneando';
  if (imp.goal === 'haul') return 'Lleva oro a la Tesorería';
  if (imp.goal === 'carry')
    return imp.carryKind === 'corpse' ? 'Lleva un cadáver' : 'Lleva una criatura';
  if (imp.goal === 'task') {
    const working = imp.mode === 'working';
    if (task) return IMP_TASK_LABELS[task][working ? 0 : 1];
    return working ? 'Trabajando' : 'Va a trabajar';
  }
  return 'Libre';
}

/** Color principal de cada trampa, puerta o muro (sus piezas están en `models.ts`). */
export interface TrapLook {
  color: RGB;
}

export const TRAP_LOOKS: Readonly<Record<string, TrapLook>> = {
  spikeTrap: { color: [0.75, 0.75, 0.8] },
  boulderTrap: { color: [0.5, 0.45, 0.4] },
  crushingWalls: { color: [0.4, 0.4, 0.45] },
  frostTrap: { color: [0.55, 0.85, 1] },
  fireTrap: { color: [0.95, 0.4, 0.1] },
  lightningTrap: { color: [0.95, 0.9, 0.3] },
  arrowTrap: { color: [0.5, 0.36, 0.22] },
  flameThrower: { color: [1, 0.5, 0.12] },
  glueTrap: { color: [0.85, 0.8, 0.55] },
  poisonCloud: { color: [0.45, 0.9, 0.3] },
  basicDoor: { color: [0.55, 0.38, 0.2] },
  reinforcedDoor: { color: [0.42, 0.45, 0.55] },
  stoneWall: { color: [0.52, 0.5, 0.47] },
  obsidianWall: { color: [0.16, 0.1, 0.22] },
  spikedWall: { color: [0.3, 0.26, 0.24] },
};

export const trapLookOf = (id: string): TrapLook => TRAP_LOOKS[id] ?? { color: [0.9, 0.9, 0.2] };

/** Brillo verde que late sobre una criatura envenenada (cero si no lo está). Una vez por segundo y medio. */
const NO_POISON: RGB = [0, 0, 0];
const CALM_SCALE = { x: 1, y: 1 };

export function poisonGlow(poisoned: boolean, timeSeconds: number): RGB {
  if (!poisoned) return NO_POISON;
  const k = 0.55 + 0.45 * Math.sin((timeSeconds * Math.PI * 2) / 1.5);
  return [0.08 * k, 0.42 * k, 0.04 * k];
}

export interface OwnerMark {
  /** Se dibuja el símbolo sobre la barra de vida. */
  show: boolean;
  /** Color del dueño (el símbolo es el mismo para todos los rivales; el color dice de quién es). */
  color: RGB;
}

export interface CreatureBar {
  /** Se dibuja la barra de vida. */
  show: boolean;
  /** Color del marco de la barra (el del jugador dueño); `null` = sin marco. */
  frame: RGB | null;
  /** Color del relleno: el de `hpColor` en las propias y siempre rojo en las enemigas. */
  fill: RGB;
}

/** Relleno de la barra de las enemigas: rojo fijo, para no confundirlas nunca con las propias (que van en verde). */
export const ENEMY_BAR_FILL: RGB = [0.85, 0.15, 0.15];

/**
 * Barra de vida de una criatura: solo se enseña si está herida. Las propias, sin marco y en verde, amarillo o rojo según
 * lo que les quede; las enemigas, siempre en rojo y con un marco del color del jugador al que pertenecen. (Antes las
 * enemigas la llevaban siempre: sana se veía verde, como las propias, y confundía.)
 */
export function creatureBarOf(owner: number, localPlayer: number, hpFrac: number): CreatureBar {
  const enemy = owner !== localPlayer;
  return {
    show: hpFrac < 1,
    frame: enemy ? playerColor(owner) : null,
    fill: enemy ? ENEMY_BAR_FILL : hpColor(hpFrac),
  };
}

/** Símbolo distintivo de las unidades enemigas: solo las que no son del jugador local. */
export function ownerMarkOf(owner: number, localPlayer: number): OwnerMark {
  return { show: owner !== localPlayer, color: playerColor(owner) };
}
