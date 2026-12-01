import { clearOrder } from './behavior';
import { areaDamage, isHasted } from './combat';
import { creatureMaxHp } from './creatureStats';
import { destroyTrap, trapMaxHp } from './traps';
import { startPossession } from './possession';
import type { Rules } from './rules';
import type { MatchState, PlayerState, SimEvent } from './types';

/** Efectos de hechizo ya validados (Acelerar, Curar, Rayo, Llamada a las armas y Retirada). */
export function castEffect(
  state: MatchState,
  rules: Rules,
  player: PlayerState,
  spellId: string,
  tile: number,
  creatureId: number | undefined,
  events: SimEvent[],
): void {
  const spell = rules.spells[spellId];
  if (!spell) return;
  const rate = rules.data.global.tickRate;
  const x = (tile % state.width) + 0.5;
  const y = Math.floor(tile / state.width) + 0.5;
  const e = spell.effect;
  switch (e.type) {
    case 'retreat': {
      // Las propias cerca del punto dejan lo que hacían (también el combate) y vuelven al Corazón.
      const until = state.tick + Math.round(e.durationSeconds * rate);
      for (const c of state.creatures) {
        if (c.owner !== player.id || c.held || c.downedUntil > 0 || c.prisonerOf !== 0) continue;
        if (c.id === player.possessId) continue;
        if (Math.hypot(c.x - x, c.y - y) > e.radius) continue;
        c.retreatUntil = until;
        clearOrder(c);
        c.assaultKind = 'none';
        c.assaultId = 0;
        c.doorTarget = -1;
        c.targetKind = 'none';
        c.targetId = 0;
      }
      // Y la Llamada a las armas en marcha se cancela.
      if (player.rallyTile >= 0) {
        player.rallyTile = -1;
        player.rallyUntil = 0;
        events.push({ type: 'rallyCancelled', playerId: player.id });
      }
      break;
    }
    case 'rallyPoint':
      player.rallyTile = tile;
      player.rallyUntil = state.tick + Math.round(e.durationSeconds * rate);
      break;
    case 'haste': {
      const c = state.creatures.find((k) => k.id === creatureId);
      if (c) c.hasteUntil = state.tick + Math.round(e.durationSeconds * rate);
      break;
    }
    case 'heal': {
      const c = state.creatures.find((k) => k.id === creatureId);
      if (c) {
        const ticks = Math.max(1, Math.round(e.overSeconds * rate));
        c.healTicksLeft = ticks;
        c.healPerTick = (creatureMaxHp(rules, c) * e.maxHpFraction) / ticks;
      }
      break;
    }
    case 'areaDamage':
      areaDamage(state, rules, player.id, x, y, e.radius, e.damage, events);
      break;
    case 'possess': {
      const c = state.creatures.find((k) => k.id === creatureId);
      if (c) startPossession(state, player, c, events);
      break;
    }
    case 'quake': {
      const ticks = Math.max(1, Math.round(e.durationSeconds * rate));
      state.quakes.push({
        owner: player.id,
        x,
        y,
        radius: e.radius,
        until: state.tick + ticks,
        perTick: e.maxHpFraction / ticks,
      });
      break;
    }
    default:
      break;
  }
  const c = creatureId !== undefined ? state.creatures.find((k) => k.id === creatureId) : undefined;
  events.push({
    type: 'spellCast',
    playerId: player.id,
    spell: spellId,
    x: c?.x ?? x,
    y: c?.y ?? y,
  });
}

/** Paso 8 del tick: curaciones en marcha y caducidad de la Llamada a las armas. */
export function tickSpells(state: MatchState, rules: Rules): void {
  for (const c of state.creatures) {
    if (c.healTicksLeft > 0 && c.downedUntil === 0) {
      c.hp = Math.min(creatureMaxHp(rules, c), c.hp + c.healPerTick);
      c.healTicksLeft--;
    }
  }
  for (const p of state.players) {
    if (p.rallyTile >= 0 && state.tick >= p.rallyUntil) p.rallyTile = -1;
  }
  void isHasted;
}

/**
 * Paso 8: los Temblores en marcha. Cada tick quitan a cada estructura enemiga de su círculo (trampas, puertas y muros,
 * aunque sigan ocultas) una parte de su vida máxima; al acabar el Temblor han quitado `maxHpFraction`. Una estructura
 * que ya venía dañada puede romperse. Las salas y el Corazón no tiemblan.
 */
export function tickQuakes(state: MatchState, rules: Rules, events: SimEvent[]): void {
  if (state.quakes.length === 0) return;
  for (const q of state.quakes) {
    for (const trap of state.traps.slice()) {
      if (trap.owner === q.owner) continue;
      const tx = (trap.tile % state.width) + 0.5;
      const ty = Math.floor(trap.tile / state.width) + 0.5;
      if (Math.hypot(tx - q.x, ty - q.y) > q.radius) continue;
      trap.hp -= trapMaxHp(rules, trap) * q.perTick;
      if (trap.hp <= 0) destroyTrap(state, rules, trap, events);
    }
  }
  state.quakes = state.quakes.filter((q) => state.tick + 1 < q.until);
}
