/**
 * Alcance del ataque al poseer (solo dibujo): el anillo con el alcance de la criatura poseída, qué enemigos tiene a
 * tiro y el destello de cada golpe (un abanico delante si es cuerpo a cuerpo; un trazo hasta el objetivo, o hasta su
 * alcance, si ataca a distancia). Puro y probado; `render/reachView.ts` lo dibuja.
 */
import {
  attackReach,
  inAttackRange,
  isRanged,
  type Creature,
  type MatchState,
  type rulesOf,
} from '@dm/shared';

type Rules = ReturnType<typeof rulesOf>;

/** Segundos que dura el destello de un golpe. */
export const SWING_SECONDS = 0.35;
/** Medio ángulo del abanico de un golpe cuerpo a cuerpo (radianes): 60° a cada lado. */
export const MELEE_HALF_ARC = Math.PI / 3;

/** Un enemigo a tiro (posición en tiles). */
export interface InReach {
  kind: 'creature' | 'imp';
  id: number;
  x: number;
  y: number;
}

/** Alcance de la criatura, si ataca a distancia y qué enemigos tiene ahora a tiro (los más cercanos primero). */
export function reachOf(
  state: MatchState,
  rules: Rules,
  c: Creature,
): { reach: number; ranged: boolean; inReach: InReach[] } {
  const inReach: Array<InReach & { d: number }> = [];
  const add = (kind: InReach['kind'], u: { id: number; x: number; y: number }) => {
    if (inAttackRange(state, rules, c, u.x, u.y))
      inReach.push({ kind, id: u.id, x: u.x, y: u.y, d: Math.hypot(u.x - c.x, u.y - c.y) });
  };
  for (const o of state.creatures)
    if (o.owner !== c.owner && !o.held && o.hp > 0) add('creature', o);
  for (const i of state.imps) if (i.owner !== c.owner && !i.held && i.hp > 0) add('imp', i);
  inReach.sort((a, b) => a.d - b.d || a.id - b.id);
  return {
    reach: attackReach(rules, c),
    ranged: isRanged(rules, c),
    inReach: inReach.map(({ kind, id, x, y }) => ({ kind, id, x, y })),
  };
}

/** Diferencia de ángulo (0 a π) entre el rumbo de la criatura y la dirección a un punto. Rumbo: (sin f, cos f). */
export function angleOff(
  c: { x: number; y: number; facing: number },
  x: number,
  y: number,
): number {
  let d = Math.atan2(x - c.x, y - c.y) - c.facing;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

/** El destello de un golpe: desde dónde, hacia dónde y cuándo empezó. */
export interface Swing {
  x: number;
  y: number;
  facing: number;
  reach: number;
  ranged: boolean;
  /** A distancia: hasta dónde llega el trazo (el objetivo o el alcance máximo). */
  toX: number;
  toY: number;
  born: number;
}

/**
 * Destello del golpe que acaba de dar la criatura. A distancia, el trazo va al enemigo a tiro más a mano (como elige
 * la simulación: el más cercano y de frente) o, sin ninguno, hasta su alcance en la dirección en que mira.
 */
export function swingOf(
  c: { x: number; y: number; facing: number },
  reach: { reach: number; ranged: boolean; inReach: InReach[] },
  now: number,
): Swing {
  const best = [...reach.inReach].sort(
    (a, b) =>
      Math.hypot(a.x - c.x, a.y - c.y) +
      angleOff(c, a.x, a.y) -
      (Math.hypot(b.x - c.x, b.y - c.y) + angleOff(c, b.x, b.y)),
  )[0];
  const to =
    reach.ranged && best
      ? { x: best.x, y: best.y }
      : { x: c.x + Math.sin(c.facing) * reach.reach, y: c.y + Math.cos(c.facing) * reach.reach };
  return {
    x: c.x,
    y: c.y,
    facing: c.facing,
    reach: reach.reach,
    ranged: reach.ranged,
    toX: to.x,
    toY: to.y,
    born: now,
  };
}

/** Cómo va el destello `now`: `sweep` de 0 a 1 (el abanico se abre, el trazo avanza) y `alpha` de 1 a 0. */
export function swingPose(s: Swing, now: number): { sweep: number; alpha: number; done: boolean } {
  const t = (now - s.born) / SWING_SECONDS;
  return {
    sweep: Math.min(1, Math.max(0, t * 2.5)),
    alpha: Math.max(0, 1 - t),
    done: t >= 1,
  };
}

/**
 * Mira del centro de la pantalla al poseer: `front` si hay un enemigo a tiro delante (dentro del abanico de un golpe),
 * `reach` si lo hay a tiro pero no delante, `none` si no hay nadie a tiro.
 */
export function crosshairOf(
  c: { x: number; y: number; facing: number },
  inReach: readonly InReach[],
): 'none' | 'reach' | 'front' {
  if (inReach.length === 0) return 'none';
  return inReach.some((e) => angleOff(c, e.x, e.y) <= MELEE_HALF_ARC) ? 'front' : 'reach';
}
