/**
 * Poseer (hechizo del Templo de nivel 10): el jugador toma el control de una criatura propia. Mientras la posee, su IA
 * se detiene y obedece al jugador: avanza o retrocede (`forward`), se desliza de lado (`strafe`) y gira (`turn`) según
 * los comandos `possessMove`; con `possessAct` ataca (hueco 0) o usa una habilidad activa (huecos 1 en adelante). La
 * posesión acaba con `unpossess`, o sola si la criatura cae, muere, la cogen con la mano o queda aturdida.
 */
import { canStandOn, isStunned, unlockedAbilities } from './abilities';
import { castAbility } from './abilityActions';
import { stopCreature } from './behavior';
import {
  attackIntervalTicks,
  attackableTile,
  distToTileBox,
  enemiesNear,
  findUnit,
  hitStructure,
  hitUnit,
  inAttackRange,
  moveSpeed,
  attackReach,
} from './combat';
import type { Rules } from './rules';
import type { Creature, MatchState, PlayerState, SimEvent } from './types';

/** Jugador que posee a esta criatura, si alguno. */
export function possessorOf(state: MatchState, c: Pick<Creature, 'id'>): PlayerState | undefined {
  return state.players.find((p) => p.possessId === c.id);
}

/** Empieza a poseer a la criatura (deja la que poseyera antes). */
export function startPossession(
  state: MatchState,
  player: PlayerState,
  c: Creature,
  events: SimEvent[],
): void {
  if (player.possessId) endPossession(state, player, events);
  player.possessId = c.id;
  player.possessInput = [0, 0, 0];
  stopCreature(c);
  c.assaultKind = 'none';
  c.assaultId = 0;
  events.push({ type: 'possessed', playerId: player.id, creatureId: c.id });
}

/** Deja de poseer: la criatura vuelve a su IA desde parada. */
export function endPossession(state: MatchState, player: PlayerState, events: SimEvent[]): void {
  const id = player.possessId;
  if (!id) return;
  player.possessId = 0;
  player.possessInput = [0, 0, 0];
  const c = state.creatures.find((k) => k.id === id);
  if (c) stopCreature(c);
  events.push({ type: 'unpossessed', playerId: player.id, creatureId: id });
}

/** ¿Puede estar en (x, y) sin meterse en un muro? Mira el tile de su centro y los de su borde. */
function fits(state: MatchState, rules: Rules, c: Creature, x: number, y: number): boolean {
  const r = rules.data.global.possession.bodyRadius;
  for (const [dx, dy] of [
    [0, 0],
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r],
  ] as const) {
    const tx = Math.floor(x + dx);
    const ty = Math.floor(y + dy);
    if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return false;
    if (!canStandOn(state, rules, c, ty * state.width + tx)) return false;
  }
  return true;
}

/**
 * Paso de la posesión (antes de mover al resto): la criatura poseída gira y se mueve según lo que manda su jugador,
 * deslizándose por los muros (primero en x y luego en y). Si ya no se puede poseer, se acaba.
 */
export function tickPossession(state: MatchState, rules: Rules, events: SimEvent[]): void {
  for (const p of state.players) {
    if (!p.possessId) continue;
    const c = state.creatures.find((k) => k.id === p.possessId);
    if (!c || c.owner !== p.id || c.hp <= 0 || c.downedUntil > 0 || c.held || p.eliminated) {
      endPossession(state, p, events);
      continue;
    }
    c.goal = 'none';
    c.mode = 'idle';
    c.path = [];
    if (isStunned(state, c)) continue;
    const [forward, strafe, turn] = p.possessInput as [number, number, number];
    // Girar a la derecha (en la vista en primera persona) es restar al rumbo: adelante = (sen, cos) y la derecha de la
    // pantalla queda hacia −x cuando se mira hacia +y.
    c.facing -=
      ((turn * rules.data.global.possession.turnDegreesPerSecond * Math.PI) / 180) * rules.dt;
    if (forward === 0 && strafe === 0) continue;
    // Adelante = (sen, cos) del rumbo; a la derecha, girado un cuarto de vuelta.
    const fx = Math.sin(c.facing);
    const fy = Math.cos(c.facing);
    let vx = fx * forward - fy * strafe;
    let vy = fy * forward + fx * strafe;
    const len = Math.hypot(vx, vy) || 1;
    const step = moveSpeed(state, rules, c) * rules.dt;
    vx = (vx / len) * step;
    vy = (vy / len) * step;
    if (fits(state, rules, c, c.x + vx, c.y)) c.x += vx;
    if (fits(state, rules, c, c.x, c.y + vy)) c.y += vy;
  }
}

/** Lo que tiene delante (ángulo con su rumbo, 0 = justo enfrente). */
function angleTo(c: Creature, x: number, y: number): number {
  let d = Math.atan2(x - c.x, y - c.y) - c.facing;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

/**
 * Acción de la criatura poseída. Hueco 0: golpe normal al enemigo más a mano (el de delante antes que el de al lado) o,
 * si no hay, a la estructura enemiga que tenga delante. Huecos 1+: su habilidad activa número `slot` contra el enemigo
 * más cercano a su alcance. Devuelve si hizo algo.
 */
export function possessAct(
  state: MatchState,
  rules: Rules,
  player: PlayerState,
  slot: number,
  events: SimEvent[],
): boolean {
  const c = state.creatures.find((k) => k.id === player.possessId);
  if (!c || state.tick < c.attackReadyTick || isStunned(state, c)) return false;
  const rate = rules.data.global.tickRate;
  if (slot === 0) {
    const options = enemiesNear(state, c, attackReach(rules, c))
      .filter((e) => inAttackRange(state, rules, c, e.x, e.y))
      .sort(
        (a, b) => a.dist + angleTo(c, a.x, a.y) - (b.dist + angleTo(c, b.x, b.y)) || a.id - b.id,
      );
    const pick = options[0];
    if (pick) {
      const target = findUnit(state, pick.kind, pick.id);
      if (!target) return false;
      hitUnit(state, rules, c, pick.kind, target, events);
      c.attackReadyTick = state.tick + attackIntervalTicks(state, rules, c);
      return true;
    }
    // Sin enemigos: la estructura enemiga de delante (puerta, muro, trampa revelada, sala o Corazón).
    const reach = rules.data.global.combat.structureReach + 0.4;
    for (const k of [0.5, 0.9]) {
      const tx = Math.floor(c.x + Math.sin(c.facing) * k);
      const ty = Math.floor(c.y + Math.cos(c.facing) * k);
      if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) continue;
      const tile = ty * state.width + tx;
      if (!attackableTile(state, rules, c.owner, tile)) continue;
      if (distToTileBox(state, c.x, c.y, tile) > reach) continue;
      hitStructure(state, rules, c, tile, events);
      c.attackReadyTick = state.tick + attackIntervalTicks(state, rules, c);
      return true;
    }
    return false;
  }
  const actives = unlockedAbilities(rules, c).filter((a) => a.kind === 'active');
  const a = actives[slot - 1];
  if (!a || state.tick < (c.abilityReady[a.id] ?? 0)) return false;
  const near = enemiesNear(state, c, (a.rangeTiles ?? 0) + 1e-9).sort(
    (x, y) => x.dist - y.dist || x.id - y.id,
  );
  for (const e of near) {
    const target = findUnit(state, e.kind, e.id);
    if (!target) continue;
    if (!castAbility(state, rules, c, target, e.kind === 'creature', a, events)) continue;
    c.abilityReady[a.id] = state.tick + Math.round((a.cooldownSeconds ?? 0) * rate);
    c.attackReadyTick = state.tick + attackIntervalTicks(state, rules, c);
    return true;
  }
  return false;
}
