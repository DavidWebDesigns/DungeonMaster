import type { Rules } from './rules';
import type { MatchState, PlayerId, PlayerState, SimEvent } from './types';

export function getPlayer(state: MatchState, id: PlayerId): PlayerState | undefined {
  return state.players.find((p) => p.id === id);
}

/** Oro que caben las Tesorerías de un jugador (1.000 por tile en el MVP). */
export function treasuryCapacity(state: MatchState, rules: Rules, playerId: PlayerId): number {
  let cap = 0;
  for (const room of state.rooms) {
    if (room.owner !== playerId) continue;
    cap += (rules.roomDefs[room.type]?.goldCapacityPerTile ?? 0) * room.tiles.length;
  }
  return cap;
}

/** Oro que llevan ahora los Imps del jugador. */
export function carriedGold(state: MatchState, playerId: PlayerId): number {
  let sum = 0;
  for (const imp of state.imps) if (imp.owner === playerId) sum += imp.carry;
  return sum;
}

/** Hueco libre en la Tesorería, contando lo que los Imps ya llevan encima. Si es 0, no se mina. */
export function goldRoom(state: MatchState, rules: Rules, player: PlayerState): number {
  return Math.max(
    0,
    treasuryCapacity(state, rules, player.id) - player.gold - carriedGold(state, player.id),
  );
}

export function impCount(state: MatchState, playerId: PlayerId): number {
  let n = 0;
  for (const imp of state.imps) if (imp.owner === playerId) n++;
  return n;
}

/** Tiles reclamados por el jugador (suelo propio caminable). */
export function claimedTileCount(state: MatchState, rules: Rules, playerId: PlayerId): number {
  let n = 0;
  for (let i = 0; i < state.owner.length; i++) {
    if (state.owner[i] === playerId && rules.walkable[state.terrain[i] as number]) n++;
  }
  return n;
}

/**
 * Bono de un tipo de sala del jugador que crece con sus tiles (LevelBonus): cada sala da `perTile` por tile, o `max` si
 * está en su nivel máximo; varias salas suman y el total nunca pasa de `max`. 0 si la sala no da ese bono.
 */
export function roomBonus(
  state: MatchState,
  rules: Rules,
  playerId: PlayerId,
  room: string,
  field: 'spellCooldownBonus' | 'manaRegenBonus' | 'manaMaxBonus',
): number {
  const def = rules.roomDefs[room];
  const bonus = def?.[field];
  if (!bonus) return 0;
  const maxLevel = def.maxTiles ?? Infinity;
  let sum = 0;
  for (const r of state.rooms) {
    if (r.owner !== playerId || r.type !== room) continue;
    sum += r.tiles.length >= maxLevel ? bonus.max : r.tiles.length * bonus.perTile;
  }
  return Math.min(bonus.max, sum);
}

/** Bono (LevelBonus) de una sola sala según sus tiles: `perTile` por tile, o `max` en su nivel máximo. */
export function roomLevelBonus(
  rules: Rules,
  room: { type: string; tiles: readonly number[] },
  bonus: { perTile: number; max: number },
): number {
  const maxLevel = rules.roomDefs[room.type]?.maxTiles ?? Infinity;
  return room.tiles.length >= maxLevel
    ? bonus.max
    : Math.min(bonus.max, room.tiles.length * bonus.perTile);
}

/** Maná máximo del jugador: el de global.json más lo que dan sus Cementerios. */
export function manaMax(state: MatchState, rules: Rules, playerId: PlayerId): number {
  return (
    rules.data.global.mana.max + roomBonus(state, rules, playerId, 'graveyard', 'manaMaxBonus')
  );
}

/** Cuánto se acortan los enfriamientos de los hechizos por las Bibliotecas (0,15 = −15 %). */
export function spellCooldownReduction(
  state: MatchState,
  rules: Rules,
  playerId: PlayerId,
): number {
  return roomBonus(state, rules, playerId, 'library', 'spellCooldownBonus');
}

/** Cuánto aceleran los Templos la regeneración de maná (0,25 = +25 %). */
export function manaRegenBonus(state: MatchState, rules: Rules, playerId: PlayerId): number {
  return roomBonus(state, rules, playerId, 'temple', 'manaRegenBonus');
}

/**
 * Regeneración de maná por segundo: base + bonus por tile reclamado, con tope; y todo eso acelerado por los Templos.
 */
export function manaRegenPerSecond(state: MatchState, rules: Rules, playerId: PlayerId): number {
  const m = rules.data.global.mana;
  const base = Math.min(
    m.regenBasePerSecond +
      m.regenPerClaimedTilePerSecond * claimedTileCount(state, rules, playerId),
    m.regenCapPerSecond,
  );
  return base * (1 + manaRegenBonus(state, rules, playerId));
}

/** Coste de Crear Imp: base + extra por cada Imp que ya tiene el jugador. */
export function createImpCost(state: MatchState, rules: Rules, playerId: PlayerId): number {
  const spell = rules.spells['createImp'];
  if (!spell) throw new Error('spells.json no define createImp');
  return spell.mana + (spell.manaPerImp ?? 0) * impCount(state, playerId);
}

/** Paso 2 del tick: maná (sin pasar del máximo; si ya lo pasaba porque se perdió un Cementerio, no lo pierde). */
export function tickEconomy(state: MatchState, rules: Rules, events: SimEvent[] = []): void {
  for (const p of state.players) {
    if (p.eliminated) continue;
    const max = manaMax(state, rules, p.id);
    if (p.mana >= max) continue;
    const regen = manaRegenPerSecond(state, rules, p.id) * rules.dt;
    p.mana = Math.min(max, p.mana + regen);
  }
  tickRoomGold(state, rules, events);
}

/**
 * Salas con `goldPulse` (Tesorería y Casino de nivel 10): cada `seconds` dan `amount` de oro a su dueño, hasta donde
 * quepa en sus Tesorerías. El reloj (`room.timer`) solo corre mientras la sala tiene el nivel; si lo pierde, vuelve a 0.
 */
function tickRoomGold(state: MatchState, rules: Rules, events: SimEvent[]): void {
  for (const room of state.rooms) {
    const pulse = rules.roomDefs[room.type]?.goldPulse;
    if (!pulse) continue;
    const owner = state.players.find((p) => p.id === room.owner);
    if (!owner || owner.eliminated || room.tiles.length < pulse.minLevel) {
      room.timer = 0;
      continue;
    }
    room.timer++;
    if (room.timer < Math.round(pulse.seconds * rules.data.global.tickRate)) continue;
    room.timer = 0;
    const amount = Math.min(pulse.amount, goldRoom(state, rules, owner));
    if (amount <= 0) continue;
    owner.gold += amount;
    const t = room.tiles[0] as number;
    events.push({
      type: 'roomGold',
      playerId: owner.id,
      roomId: room.id,
      amount,
      x: (t % state.width) + 0.5,
      y: Math.floor(t / state.width) + 0.5,
    });
  }
}
