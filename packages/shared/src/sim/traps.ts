/**
 * Trampas: se colocan en un tile de suelo propio (como una sala) cuando se tiene la sala que exige cada una
 * (la Cámara de tortura). Las construyen los Imps; una vez armadas, se disparan solas contra los enemigos que
 * pasan cerca. Son invisibles para el rival.
 */
import { applyStatus, isImmune } from './abilities';
import { poisonCreature } from './poison';
import { areaDamage, hasLineOfSight } from './combat';
import { clampGold, maxRoomLevel, missingRooms } from './rooms';
import type { Rules } from './rules';
import { removeTask, setTask } from './tasks';
import { isDoorDef, type ArmedTrapDef, type TrapDef } from '../schemas';
import { syncDoors } from './doors';
import { trapMaxHp } from './trapStats';

export { trapMaxHp };
import type { Creature, ErrorCode, Imp, MatchState, PlayerState, SimEvent, Trap } from './types';

export type TrapCheck = { ok: true; cost: number } | { ok: false; error: ErrorCode };

export function trapAt(state: MatchState, tile: number): Trap | undefined {
  return state.traps.find((t) => t.tile === tile);
}

/** ¿Le falta al jugador la sala de cierto nivel que pide la trampa (las del Taller de nivel 10)? */
export function missingRoomLevel(state: MatchState, playerId: number, def: TrapDef): boolean {
  const need = isDoorDef(def) ? undefined : def.requiresRoomLevel;
  return !!need && maxRoomLevel(state, playerId, need.room) < need.minLevel;
}

/** Coste de mejorar una trampa a nivel 2 (o error si no se puede: ajena, sin construir, ya mejorada, sin Taller...). */
export function checkUpgradeTrap(
  state: MatchState,
  rules: Rules,
  player: PlayerState,
  tile: number,
): TrapCheck {
  const trap = trapAt(state, tile);
  // Ajena o inexistente da la misma respuesta (no se sondean trampas ocultas).
  if (!trap || trap.owner !== player.id) return { ok: false, error: 'INVALID_TARGET' };
  const def = rules.data.traps.find((d) => d.id === trap.type);
  if (!def || isDoorDef(def) || !trap.built || (trap.level ?? 1) >= 2)
    return { ok: false, error: 'INVALID_TARGET' };
  const up = rules.data.global.trapUpgrade;
  if (maxRoomLevel(state, player.id, up.requires.room) < up.requires.minLevel)
    return { ok: false, error: 'REQUIRES_ROOM' };
  const cost = Math.round(def.goldCost * up.goldCostFraction);
  if (player.gold < cost) return { ok: false, error: 'NO_GOLD' };
  return { ok: true, cost };
}

/** Mejora la trampa (ya validada): cobra y sube su vida máxima; la vida que tenía sube lo mismo. */
export function upgradeTrapNow(
  state: MatchState,
  rules: Rules,
  player: PlayerState,
  tile: number,
  cost: number,
  events: SimEvent[],
): void {
  const trap = trapAt(state, tile);
  if (!trap) return;
  const before = trapMaxHp(rules, trap);
  player.gold -= cost;
  trap.level = 2;
  trap.hp += trapMaxHp(rules, trap) - before;
  events.push({ type: 'trapUpgraded', playerId: player.id, trap: trap.type, tile });
}

/** ¿Tiene el tile muro (no caminable) a dos lados opuestos? Es un pasillo de 1 tile. */
export function isCorridor(state: MatchState, rules: Rules, tile: number): boolean {
  const blocked = (dx: number, dy: number) => {
    const x = (tile % state.width) + dx;
    const y = Math.floor(tile / state.width) + dy;
    if (x < 0 || y < 0 || x >= state.width || y >= state.height) return true;
    return !rules.walkable[state.terrain[y * state.width + x] as number];
  };
  return (blocked(-1, 0) && blocked(1, 0)) || (blocked(0, -1) && blocked(0, 1));
}

/** Comprueba si el jugador puede colocar la trampa en ese tile (sin gastar nada). */
export function checkBuildTrap(
  state: MatchState,
  rules: Rules,
  player: PlayerState,
  trapId: string,
  tile: number,
): TrapCheck {
  const def = rules.data.traps.find((t) => t.id === trapId);
  if (!def) return { ok: false, error: 'INVALID_COMMAND' };
  if (
    missingRooms(state, player.id, def.requiresRooms).length > 0 ||
    missingRoomLevel(state, player.id, def)
  )
    return { ok: false, error: 'REQUIRES_ROOM' };
  const terrain = rules.terrain[state.terrain[tile] as number];
  // Suelo propio libre: construible, sin sala y sin otra trampa.
  if (
    !terrain?.buildable ||
    state.owner[tile] !== player.id ||
    state.roomAt[tile] !== 0 ||
    trapAt(state, tile)
  ) {
    return { ok: false, error: 'INVALID_TARGET' };
  }
  // Paredes aplastantes: solo en un pasillo de 1 tile (muro a dos lados opuestos).
  if (!isDoorDef(def) && def.effect.type === 'crushingWalls' && !isCorridor(state, rules, tile))
    return { ok: false, error: 'INVALID_TARGET' };
  if (player.gold < def.goldCost) return { ok: false, error: 'NO_GOLD' };
  return { ok: true, cost: def.goldCost };
}

/** Coloca la trampa (ya validada), cobra su coste y manda a los Imps a construirla. */
export function placeTrapNow(
  state: MatchState,
  rules: Rules,
  player: PlayerState,
  trapId: string,
  tile: number,
  events: SimEvent[],
): void {
  const def = rules.data.traps.find((t) => t.id === trapId);
  if (!def) return;
  player.gold -= def.goldCost;
  const trap: Trap = {
    id: state.nextTrapId++,
    type: trapId,
    owner: player.id,
    tile,
    built: false,
    readyAt: 0,
    hp: def.hp,
    usesLeft: isDoorDef(def) ? 0 : (def.uses ?? 0),
    level: 1,
    // Una puerta se ve siempre; una trampa, solo tras su primer disparo.
    revealed: isDoorDef(def),
  };
  state.traps.push(trap);
  setTask(state, player.id, 'buildTrap', tile);
  events.push({ type: 'trapPlaced', playerId: player.id, trapId: trap.id, trap: trapId, tile });
}

/** Vende o desmonta una trampa: devuelve su parte del coste (todo si aún no está construida). */
export function sellTrapNow(
  state: MatchState,
  rules: Rules,
  player: PlayerState,
  trap: Trap,
  events: SimEvent[],
): void {
  const def = rules.data.traps.find((t) => t.id === trap.type);
  if (def) player.gold += Math.floor(def.goldCost * (trap.built ? def.sellRefund : 1));
  clampGold(state, rules, player);
  state.traps = state.traps.filter((t) => t.id !== trap.id);
  syncDoors(state, rules);
  for (const k of state.tasks.filter((k) => k.tile === trap.tile && k.owner === trap.owner)) {
    removeTask(state, k.id);
  }
  events.push({ type: 'trapSold', playerId: player.id, trap: trap.type, tile: trap.tile });
}

/**
 * La trampa desaparece con sus tareas y avisa: destruida (daño o desgaste) o, con `spent`, gastada (su último uso).
 */
export function destroyTrap(
  state: MatchState,
  rules: Rules,
  trap: Trap,
  events: SimEvent[],
  spent = false,
): void {
  state.traps = state.traps.filter((t) => t.id !== trap.id);
  syncDoors(state, rules);
  for (const k of state.tasks.filter((k) => k.tile === trap.tile && k.owner === trap.owner))
    removeTask(state, k.id);
  events.push({
    type: 'trapDestroyed',
    playerId: trap.owner,
    trap: trap.type,
    tile: trap.tile,
    x: (trap.tile % state.width) + 0.5,
    y: Math.floor(trap.tile / state.width) + 0.5,
    ...(spent ? { spent: true } : {}),
  });
}

/** Daño directo de una trampa a una unidad (sin atacante: no da experiencia). */
function hurt(
  state: MatchState,
  trapOwner: number,
  u: Creature | Imp,
  damage: number,
  events: SimEvent[],
): void {
  u.hp -= damage;
  u.attackedBy = 0;
  u.attackedTick = state.tick;
  if ('attackedByKind' in u) u.attackedByKind = 'none';
  events.push({
    type: 'hit',
    attackerOwner: trapOwner,
    targetOwner: u.owner,
    targetKind: 'type' in u ? 'creature' : 'imp',
    damage,
    x: u.x,
    y: u.y,
  });
}

const alive = (state: MatchState, owner: number) =>
  state.players.some((p) => p.id === owner && !p.eliminated);

/** Unidades enemigas de la trampa (criaturas primero), por distancia y luego por id. */
function enemiesOf(
  state: MatchState,
  rules: Rules,
  trap: Trap,
  x: number,
  y: number,
): Array<{ u: Creature | Imp; d: number }> {
  const out: Array<{ u: Creature | Imp; d: number }> = [];
  // Quien es inmune a las trampas (el Fantasma) ni las dispara ni recibe nada de ellas.
  for (const c of state.creatures)
    if (
      c.owner !== trap.owner &&
      !c.held &&
      c.hp > 0 &&
      alive(state, c.owner) &&
      !isImmune(rules, c, 'traps')
    )
      out.push({ u: c, d: Math.hypot(c.x - x, c.y - y) });
  for (const i of state.imps)
    if (i.owner !== trap.owner && !i.held && i.hp > 0 && alive(state, i.owner))
      out.push({ u: i, d: Math.hypot(i.x - x, i.y - y) });
  return out.sort((a, b) => a.d - b.d);
}

/** Las trampas que disparan algo (flecha, llamas, pegamento) necesitan ver a su objetivo. */
const SHOOTS = new Set(['bolt', 'cone', 'glue']);

/** Quien dispara la trampa ahora mismo (el más cercano que cumple su disparador), si hay alguien. */
function triggerer(
  state: MatchState,
  rules: Rules,
  trap: Trap,
  def: ArmedTrapDef,
  x: number,
  y: number,
) {
  for (const e of enemiesOf(state, rules, trap, x, y)) {
    if (e.d > def.triggerRadius) break;
    if (def.trigger === 'lineOfSight') {
      const aligned = Math.abs(e.u.x - x) < 0.6 || Math.abs(e.u.y - y) < 0.6;
      if (!aligned || !hasLineOfSight(state, rules, x, y, e.u.x, e.u.y)) continue;
    } else if (SHOOTS.has(def.effect.type) && !hasLineOfSight(state, rules, x, y, e.u.x, e.u.y))
      continue;
    return e.u;
  }
  return undefined;
}

/** La criatura enemiga que golpeó la trampa hace menos de `retaliateSeconds` (si sigue en pie y a la vista). */
function retaliationTarget(
  state: MatchState,
  rules: Rules,
  trap: Trap,
  def: ArmedTrapDef,
): Creature | undefined {
  if (def.retaliateSeconds === undefined || !trap.hitBy || trap.hitTick === undefined)
    return undefined;
  if (state.tick - trap.hitTick > def.retaliateSeconds * rules.data.global.tickRate)
    return undefined;
  const c = state.creatures.find((k) => k.id === trap.hitBy);
  if (
    !c ||
    c.owner === trap.owner ||
    c.held ||
    c.hp <= 0 ||
    !alive(state, c.owner) ||
    isImmune(rules, c, 'traps')
  )
    return undefined;
  return c;
}

function fire(
  state: MatchState,
  rules: Rules,
  trap: Trap,
  def: ArmedTrapDef,
  x: number,
  y: number,
  who: Creature | Imp,
  events: SimEvent[],
): void {
  const fx = def.effect;
  switch (fx.type) {
    case 'areaDamage':
    case 'crushingWalls':
      areaDamage(state, rules, trap.owner, x, y, fx.radius, fx.damage, events, true);
      break;
    case 'freezeArea': {
      areaDamage(state, rules, trap.owner, x, y, fx.radius, fx.damage, events, true);
      for (const e of enemiesOf(state, rules, trap, x, y))
        if (e.d <= fx.radius && 'type' in e.u && e.u.hp > 0)
          applyStatus(state, rules, e.u, 'root', 0, fx.freezeSeconds);
      break;
    }
    case 'rollingBoulder': {
      // Rueda en línea recta hacia quien la disparó, hasta chocar con un muro, y mata en el acto al primer enemigo
      // que encuentra en su camino.
      const horizontal = Math.abs(who.x - x) >= Math.abs(who.y - y);
      const dir = horizontal ? Math.sign(who.x - x) || 1 : Math.sign(who.y - y) || 1;
      let reach = 0;
      for (let k = 1; k <= 20; k++) {
        const tx = Math.floor(horizontal ? x + dir * k : x);
        const ty = Math.floor(horizontal ? y : y + dir * k);
        if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) break;
        if (!rules.walkable[state.terrain[ty * state.width + tx] as number]) break;
        reach = k;
      }
      let first: Creature | Imp | undefined;
      let firstAlong = Infinity;
      for (const e of enemiesOf(state, rules, trap, x, y)) {
        const along = horizontal ? (e.u.x - x) * dir : (e.u.y - y) * dir;
        const across = horizontal ? Math.abs(e.u.y - y) : Math.abs(e.u.x - x);
        if (across < 0.6 && along >= -0.5 && along <= reach + 0.5 && along < firstAlong) {
          first = e.u;
          firstAlong = along;
        }
      }
      if (first) {
        hurt(state, trap.owner, first, first.hp, events);
        first.hp = 0;
        if ('type' in first) first.slain = true;
      }
      events.push({
        type: 'boulderRolled',
        playerId: trap.owner,
        x,
        y,
        dx: horizontal ? dir : 0,
        dy: horizontal ? 0 : dir,
        tiles: reach + 0.5,
      });
      break;
    }
    case 'bolt':
      hurt(state, trap.owner, who, fx.damage, events);
      break;
    case 'cone': {
      // Chorro de fuego hacia quien la disparó: todos los enemigos dentro del cono (y con línea de visión).
      const aim = Math.atan2(who.y - y, who.x - x);
      const half = (fx.halfAngleDegrees * Math.PI) / 180;
      for (const e of enemiesOf(state, rules, trap, x, y)) {
        if (e.d > fx.range) break;
        let diff = Math.abs(Math.atan2(e.u.y - y, e.u.x - x) - aim);
        if (diff > Math.PI) diff = 2 * Math.PI - diff;
        if ((e.d < 0.5 || diff <= half) && hasLineOfSight(state, rules, x, y, e.u.x, e.u.y))
          hurt(state, trap.owner, e.u, fx.damage, events);
      }
      break;
    }
    case 'glue':
      // Pegamento donde está quien la disparó: ralentiza a las criaturas enemigas de alrededor.
      for (const e of enemiesOf(state, rules, trap, who.x, who.y))
        if (e.d <= fx.radius && 'type' in e.u && e.u.hp > 0)
          applyStatus(state, rules, e.u, 'slow', -fx.slow, fx.seconds);
      break;
    case 'poisonCloud':
      for (const e of enemiesOf(state, rules, trap, x, y))
        if (e.d <= fx.radius && 'type' in e.u && e.u.hp > 0)
          poisonCreature(state, rules, e.u, events);
      break;
    case 'chainLightning': {
      const hit = new Set<Creature | Imp>([who]);
      let last: Creature | Imp = who;
      let dmg: number = fx.damage;
      hurt(state, trap.owner, who, dmg, events);
      for (let j = 1; j < fx.jumps; j++) {
        const next = enemiesOf(state, rules, trap, last.x, last.y).find(
          (e) => !hit.has(e.u) && e.d <= fx.jumpRange,
        );
        if (!next) break;
        dmg *= 1 - fx.falloff;
        hurt(state, trap.owner, next.u, dmg, events);
        hit.add(next.u);
        last = next.u;
      }
      break;
    }
  }
}

/**
 * Paso 7: las trampas armadas se disparan contra el enemigo más cercano que cumpla su disparador o, si no hay ninguno,
 * contra quien las golpea (`retaliateSeconds`). Las de usos (elementales y la piedra rodante) gastan uno y se consumen
 * al último; las demás físicas se desgastan y se rompen al quedarse sin vida. Entre disparos esperan su enfriamiento.
 */
export function updateTraps(state: MatchState, rules: Rules, events: SimEvent[]): void {
  const rate = rules.data.global.tickRate;
  for (const trap of state.traps.slice()) {
    if (!trap.built || state.tick < trap.readyAt) continue;
    const def = rules.data.traps.find((t) => t.id === trap.type);
    if (!def || isDoorDef(def)) continue;
    const owner = state.players.find((p) => p.id === trap.owner);
    if (!owner || owner.eliminated) continue;
    const x = (trap.tile % state.width) + 0.5;
    const y = Math.floor(trap.tile / state.width) + 0.5;
    let who = triggerer(state, rules, trap, def, x, y);
    let cx = x;
    let cy = y;
    if (!who) {
      // Sin nadie en su tile: contraataca a quien la está golpeando (el efecto cae sobre él).
      const attacker = retaliationTarget(state, rules, trap, def);
      if (!attacker) continue;
      who = attacker;
      cx = attacker.x;
      cy = attacker.y;
    }
    fire(state, rules, trap, def, cx, cy, who, events);
    trap.revealed = true;
    events.push({ type: 'trapTriggered', playerId: trap.owner, trap: trap.type, x, y });
    // Las de usos (elementales y la piedra rodante) gastan uno; las demás físicas se desgastan.
    if (def.uses !== undefined) trap.usesLeft--;
    else trap.hp -= def.wearPerTrigger ?? 0;
    const gone = def.uses !== undefined ? trap.usesLeft <= 0 : trap.hp <= 0;
    if (gone) destroyTrap(state, rules, trap, events, def.uses !== undefined);
    else trap.readyAt = state.tick + Math.round(def.cooldownSeconds * rate);
  }
}
