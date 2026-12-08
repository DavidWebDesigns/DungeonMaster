/**
 * Habilidades de las criaturas (ASSETS.md §3) y sus estados temporales. Todo sale de abilities.json: el código solo
 * interpreta los efectos. Las pasivas modifican el daño, el movimiento y las reglas; las activas las lanza la criatura
 * sola en combate (ver `updateAbilities`, más abajo).
 */
import type { AbilityDef, AbilityEffect, ImmunityKind, StatusKind } from '../schemas';
import { creatureMaxHp, impMaxHp } from './creatureStats';
import { doorBlocks } from './doors';
import type { Rules } from './rules';
import type { Creature, Imp, MatchState, Status } from './types';

type EffectOf<T extends AbilityEffect['type']> = Extract<AbilityEffect, { type: T }>;

/** Habilidades que la criatura ya tiene desbloqueadas por su nivel. */
export function unlockedAbilities(rules: Rules, c: Pick<Creature, 'type' | 'level'>): AbilityDef[] {
  return (rules.abilitiesOf[c.type] ?? []).filter((a) => c.level >= a.unlockLevel);
}

/** La habilidad pasiva de un tipo de efecto, si la criatura la tiene desbloqueada. */
export function passive<T extends AbilityEffect['type']>(
  rules: Rules,
  c: Pick<Creature, 'type' | 'level'>,
  type: T,
): { ability: AbilityDef; effect: EffectOf<T> } | undefined {
  for (const a of unlockedAbilities(rules, c))
    if (a.kind === 'passive' && a.effect.type === type)
      return { ability: a, effect: a.effect as EffectOf<T> };
  return undefined;
}

/** El estado activo de un tipo, si lo tiene ahora. */
export function statusOf(state: MatchState, c: Creature, kind: StatusKind): Status | undefined {
  return c.statuses.find((s) => s.kind === kind && s.until > state.tick);
}

/** ¿Hace daño mágico (marca `magicDamage` en creatures.json: Brujo, Bruja, Ángel caído)? */
export function dealsMagic(rules: Rules, attacker: Pick<Creature, 'type'>): boolean {
  return rules.creatureDefs[attacker.type]?.flags.includes('magicDamage') ?? false;
}

/**
 * ¿Pueden los golpes de `attacker` dañar a `victim`? Siempre, salvo a quien solo recibe daño mágico (inmune a
 * `physical`, el Fantasma) si el atacante no lo hace. Sirve también para no elegir (ni perseguir) a quien no puede dañar.
 */
export function canHurt(
  rules: Rules,
  attacker: Pick<Creature, 'type'>,
  victim: Creature | Imp,
): boolean {
  if (!('type' in victim) || !isImmune(rules, victim, 'physical')) return true;
  return dealsMagic(rules, attacker);
}

/** ¿Es inmune a esto (por No muerto, Hija de la lava...)? */
export function isImmune(
  rules: Rules,
  c: Pick<Creature, 'type' | 'level'>,
  to: ImmunityKind,
): boolean {
  if (passive(rules, c, 'immunity')?.effect.to.includes(to)) return true;
  return passive(rules, c, 'crossTerrain')?.effect.immuneTo?.includes(to) ?? false;
}

/**
 * Deja un estado en la criatura durante `seconds`. Si ya tenía uno del mismo tipo, se queda el que dura más
 * (sin acumular intensidad). La lista se mantiene ordenada por tipo para que el estado sea determinista.
 */
export function applyStatus(
  state: MatchState,
  rules: Rules,
  c: Creature,
  kind: StatusKind,
  value: number,
  seconds: number,
): void {
  const until = state.tick + Math.round(seconds * rules.data.global.tickRate);
  const current = c.statuses.find((s) => s.kind === kind);
  if (current) {
    if (current.until >= until && current.until > state.tick) return;
    current.until = until;
    current.value = value;
    return;
  }
  c.statuses.push({ kind, until, value });
  c.statuses.sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
}

/** Factor de velocidad por estados: 0 si está atada o aturdida; ralentizar lo reduce. */
export function statusSpeedFactor(state: MatchState, c: Creature): number {
  if (statusOf(state, c, 'stun') || statusOf(state, c, 'root')) return 0;
  const slow = statusOf(state, c, 'slow');
  return slow ? Math.max(0, 1 + slow.value) : 1;
}

export const isStunned = (state: MatchState, c: Creature): boolean => !!statusOf(state, c, 'stun');

/** Vida máxima de cualquier unidad (criatura o Imp). */
function maxHpOf(rules: Rules, u: Creature | Imp): number {
  return 'type' in u ? creatureMaxHp(rules, u) : impMaxHp(rules, u);
}

/**
 * Daño final de un golpe a partir del daño base: Debilitar del atacante, Intimidar de un enemigo cerca, Ejecución
 * contra objetivos con poca vida y Guardia de quien lo recibe. Todo se multiplica y nada usa el azar.
 */
export function adjustDamage(
  state: MatchState,
  rules: Rules,
  attacker: Creature,
  victim: Creature | Imp,
  base: number,
): number {
  if (!canHurt(rules, attacker, victim)) return 0;
  let dmg = base;
  const weaken = statusOf(state, attacker, 'weaken');
  if (weaken) dmg *= 1 + weaken.value;

  // Intimidar: el enemigo más temible de los que están cerca decide cuánto se recorta (no se acumula).
  let aura = 0;
  for (const e of state.creatures) {
    if (e.owner === attacker.owner || e.held || e.hp <= 0) continue;
    const p = passive(rules, e, 'auraDamageMod');
    if (!p || attacker.level > p.effect.maxEnemyLevel) continue;
    const radius = p.ability.radiusTiles ?? 0;
    if (Math.hypot(e.x - attacker.x, e.y - attacker.y) <= radius)
      aura = Math.min(aura, p.effect.damageMod);
  }
  dmg *= 1 + aura;

  const exec = passive(rules, attacker, 'executeBonus');
  if (exec && victim.hp / maxHpOf(rules, victim) < exec.effect.belowHpFraction)
    dmg *= 1 + exec.effect.damageBonus;

  if ('type' in victim) {
    const guard = passive(rules, victim, 'stillGuard');
    const needed = guard ? guard.effect.stillSeconds * rules.data.global.tickRate : Infinity;
    if (guard && victim.stillTicks >= needed) dmg *= 1 + guard.effect.damageTakenMod;
  }
  return dmg;
}

/** Drenar: el atacante se cura una fracción del daño que ha hecho. */
export function applyLifesteal(rules: Rules, attacker: Creature, dealt: number): void {
  const p = passive(rules, attacker, 'lifesteal');
  if (p)
    attacker.hp = Math.min(creatureMaxHp(rules, attacker), attacker.hp + dealt * p.effect.fraction);
}

/**
 * ¿Puede la criatura estar de pie en este tile? Los terrenos caminables, y además los que su habilidad de cruzar
 * terreno permite (el Ángel caído sobre agua y lava, la Salamandra sobre lava).
 */
export function canStandOn(
  state: MatchState,
  rules: Rules,
  c: Pick<Creature, 'type' | 'level' | 'owner'>,
  tile: number,
): boolean {
  return walkableFor(state, rules, c)(tile);
}

/** Función "¿se puede pisar este tile?" para una criatura, lista para usar en el cálculo de rutas (se prepara una vez). */
export function walkableFor(
  state: MatchState,
  rules: Rules,
  c: Pick<Creature, 'type' | 'level' | 'owner'>,
): (tile: number) => boolean {
  const base = groundFor(state, rules, c);
  const phase = passive(rules, c, 'phaseWalls');
  if (!phase) return base;
  const max = phase.effect.maxThickness;
  const terrain = rules.data.terrain;
  const wall = (tile: number) =>
    !base(tile) &&
    (doorBlocks(state, tile, c.owner) ||
      terrain[state.terrain[tile] as number]?.blocksSight === true);
  return (tile) => base(tile) || (wall(tile) && thinWall(state, tile, max, base, wall));
}

/**
 * ¿Es `tile` parte de un muro de como mucho `max` tiles de grosor en horizontal o en vertical, con suelo que se pisa a
 * los dos lados? (Atravesar muros del Fantasma.)
 */
function thinWall(
  state: MatchState,
  tile: number,
  max: number,
  ground: (tile: number) => boolean,
  wall: (tile: number) => boolean,
): boolean {
  const x0 = tile % state.width;
  const y0 = Math.floor(tile / state.width);
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ] as const) {
    let count = 1;
    const end = (s: number): boolean => {
      for (let k = 1; ; k++) {
        const x = x0 + dx * s * k;
        const y = y0 + dy * s * k;
        if (x < 0 || y < 0 || x >= state.width || y >= state.height) return false;
        const t = y * state.width + x;
        if (ground(t)) return true;
        if (!wall(t) || ++count > max) return false;
      }
    };
    if (end(-1) && end(1)) return true;
  }
  return false;
}

/** Lo que pisa la criatura sin atravesar muros: su suelo y lo que su habilidad de cruzar terreno permite. */
function groundFor(
  state: MatchState,
  rules: Rules,
  c: Pick<Creature, 'type' | 'level' | 'owner'>,
): (tile: number) => boolean {
  const cross = passive(rules, c, 'crossTerrain');
  // Una puerta ajena cierra el paso (la propia deja pasar).
  if (!cross)
    return (tile) =>
      rules.walkable[state.terrain[tile] as number] === true && !doorBlocks(state, tile, c.owner);
  const extra = new Set(cross.effect.terrains.map((id) => rules.terrainIndex[id]));
  return (tile) => {
    const t = state.terrain[tile] as number;
    return (rules.walkable[t] === true || extra.has(t)) && !doorBlocks(state, tile, c.owner);
  };
}

/** Cada tick: caducan los estados y se cuentan los ticks seguidos sin moverse (Guardia). */
export function tickAbilityState(state: MatchState): void {
  for (const c of state.creatures) {
    if (c.statuses.length > 0 && c.statuses.some((s) => s.until <= state.tick))
      c.statuses = c.statuses.filter((s) => s.until > state.tick);
    c.stillTicks = c.mode === 'moving' ? 0 : c.stillTicks + 1;
  }
}
