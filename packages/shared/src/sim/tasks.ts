import { trapMaxHp } from './trapStats';
import { apparentTerrain, scheduleFlood } from './terrainEvents';
import { inBounds, neighbors4, octile, tileIndex } from './grid';
import { doorBlocks, sealedAt, syncDoors } from './doors';
import { isBodyTaskValid } from './bodies';
import { maxRoomLevel, removeRoomTile } from './rooms';
import { isVeinTerrain, type Rules } from './rules';
import type { Imp, MatchState, PlayerId, SimEvent, Task, TaskKind, Trap } from './types';

/**
 * Prioridad de cada tipo de tarea (menor = antes). Llevar cuerpos va primero (salvar a una criatura derrotada y
 * recoger cadáveres); después reclamar > minar/excavar > trampas > reforzar > reclamar cerca. Los Imps eligen primero
 * la tarea más cercana (ver `assignTasks`): la prioridad solo desempata, y los cuerpos van siempre antes.
 */
export function taskPriority(task: Task, state?: MatchState): number {
  if (task.auto) return 5;
  switch (task.kind) {
    case 'rescue':
      // Salvar a una criatura propia va antes que nada (incluso que llevarse cuerpos enemigos).
      return state && isOwnRescue(state, task) ? -1 : 0;
    case 'bury':
      return 0;
    case 'claim':
      return 1;
    case 'dig':
      return 2;
    case 'buildTrap':
    case 'repairTrap':
      return 3;
    case 'reinforce':
      return 4;
  }
}

/** ¿Es una tarea de llevar a la Guarida a una criatura derrotada del propio jugador? */
export function isOwnRescue(state: MatchState, task: Task): boolean {
  if (task.kind !== 'rescue') return false;
  return state.creatures.find((c) => c.id === task.bodyId)?.owner === task.owner;
}

export function getTask(state: MatchState, id: number): Task | undefined {
  let lo = 0;
  let hi = state.tasks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = state.tasks[mid] as Task;
    if (t.id === id) return t;
    if (t.id < id) lo = mid + 1;
    else hi = mid - 1;
  }
  return undefined;
}

export function removeTask(state: MatchState, id: number): void {
  state.tasks = state.tasks.filter((t) => t.id !== id);
}

/** Suelo propio: caminable y con dueño igual al jugador. */
export function isOwnGround(
  state: MatchState,
  rules: Rules,
  tile: number,
  player: PlayerId,
): boolean {
  return state.owner[tile] === player && rules.walkable[state.terrain[tile] as number] === true;
}

function hasOwnNeighbor(state: MatchState, rules: Rules, tile: number, player: PlayerId): boolean {
  return neighbors4(state, tile).some((n) => isOwnGround(state, rules, n, player));
}

/** ¿Se puede excavar este tile (marcarlo para minar)? */
/** Muro enemigo construido que los Imps de `player` pueden romper (el de obsidiana), o undefined. */
export function impBreakableWall(
  state: MatchState,
  rules: Rules,
  tile: number,
  player: PlayerId,
): Trap | undefined {
  if (!sealedAt(state, tile)) return undefined;
  const trap = state.traps.find((t) => t.tile === tile && t.built);
  if (!trap || trap.owner === player) return undefined;
  return impWallDps(rules, trap.type) > 0 ? trap : undefined;
}

/** Vida por segundo que un Imp le quita a un muro de este tipo (0 si los Imps no pueden romperlo). */
export function impWallDps(rules: Rules, type: string): number {
  const def = rules.data.traps.find((d) => d.id === type);
  return def && 'impDamagePerSecond' in def ? (def.impDamagePerSecond ?? 0) : 0;
}

export function canDig(state: MatchState, rules: Rules, tile: number, player: PlayerId): boolean {
  // Un muro de obsidiana enemigo se marca con «excavar»: los Imps lo golpean hasta romperlo.
  if (impBreakableWall(state, rules, tile, player)) return true;
  // Un pozo sin descubrir se marca como la tierra que parece (la marca se borra al descubrirlo).
  const def = rules.terrain[apparentTerrain(state, rules, tile)];
  if (!def?.diggable) return false;
  const owner = state.owner[tile] as number;
  // Un muro reforzado ajeno también se puede excavar, pero despacio (su `digSeconds` es largo). Lo demás ajeno, no.
  return owner === 0 || owner === player || isWall(def);
}

/** Muro con dueño (reforzado): no caminable y con dueño posible. */
const isWall = (def: { walkable: boolean; ownable: boolean }): boolean =>
  !def.walkable && def.ownable;

/**
 * ¿Está conectado con el territorio del jugador? Un tile solo se reclama de verdad si toca (en cruz) suelo suyo: uno
 * ya reclamado o el de su base (Corazón y Portal). Se puede marcar antes; los Imps esperan a que conecte, así que un
 * pasillo marcado se reclama en cadena desde la base.
 */
export function claimConnected(
  state: MatchState,
  rules: Rules,
  tile: number,
  player: PlayerId,
): boolean {
  return hasOwnNeighbor(state, rules, tile, player);
}

/**
 * ¿Se puede marcar este tile para reclamar? Suelo sin dueño, o suelo enemigo sin sala protegida (Corazón, Portal).
 * Para trabajarlo, además, tiene que estar conectado (`claimConnected`).
 */
export function canClaim(state: MatchState, rules: Rules, tile: number, player: PlayerId): boolean {
  const def = rules.terrain[state.terrain[tile] as number];
  if (!def) return false;
  const owner = state.owner[tile] as number;
  if (owner === player) return false;
  if (owner === 0) return def.becomesOnClaim !== undefined;
  if (!def.walkable || !def.ownable) return false;
  // Con una puerta enemiga construida encima no se reclama: hay que romperla primero.
  if (doorBlocks(state, tile, player)) return false;
  const roomId = state.roomAt[tile] as number;
  if (!roomId) return true;
  const room = state.rooms.find((r) => r.id === roomId);
  return room ? rules.roomDefs[room.type]?.buildable === true : true;
}

/** Nivel de muro al que llevaría reforzar este tile (0 si no se puede reforzar). */
export function reinforceLevelOf(rules: Rules, tile: number, state: MatchState): number {
  const def = rules.terrain[state.terrain[tile] as number];
  if (!def?.reinforceable || def.becomesOnReinforce === undefined) return 0;
  const target = rules.terrain[rules.terrainIndex[def.becomesOnReinforce] as number];
  return target?.wallLevel ?? 0;
}

/** ¿Cumple el jugador la sala que pide este terreno para reforzarlo (por ejemplo, un Taller de nivel 10)? */
export function reinforceRoomMet(
  state: MatchState,
  rules: Rules,
  tile: number,
  player: PlayerId,
): boolean {
  const req = rules.terrain[state.terrain[tile] as number]?.reinforceRequires;
  return req === undefined || maxRoomLevel(state, player, req.room) >= req.minLevel;
}

/**
 * Forma del refuerzo sin mirar las salas: el terreno se puede reforzar, el tile es nuestro o de nadie (un muro ya
 * reforzado solo se mejora si es propio), toca suelo propio y, si se pide, lleva al muro de ese nivel.
 */
export function canReinforceShape(
  state: MatchState,
  rules: Rules,
  tile: number,
  player: PlayerId,
  level?: number,
): boolean {
  const def = rules.terrain[state.terrain[tile] as number];
  if (!def?.reinforceable) return false;
  const owner = state.owner[tile] as number;
  if (isWall(def) ? owner !== player : owner !== 0) return false;
  if (level !== undefined && reinforceLevelOf(rules, tile, state) !== level) return false;
  return hasOwnNeighbor(state, rules, tile, player);
}

export function canReinforce(
  state: MatchState,
  rules: Rules,
  tile: number,
  player: PlayerId,
  level?: number,
): boolean {
  return (
    canReinforceShape(state, rules, tile, player, level) &&
    reinforceRoomMet(state, rules, tile, player)
  );
}

/** Crea o sustituye la tarea de un tile (una tarea por tile y jugador; gana la última orden). */
export function setTask(
  state: MatchState,
  owner: PlayerId,
  kind: TaskKind,
  tile: number,
  auto = false,
  reservedBy = 0,
): Task {
  const existing = state.tasks.find((t) => t.owner === owner && t.tile === tile);
  if (existing && existing.kind === kind && !existing.auto) return existing;
  if (existing) removeTask(state, existing.id);
  const task: Task = {
    id: state.nextTaskId++,
    owner,
    kind,
    tile,
    reservedBy,
    blockedVersion: -1,
    auto,
  };
  state.tasks.push(task);
  return task;
}

export function isTaskValid(state: MatchState, rules: Rules, task: Task): boolean {
  switch (task.kind) {
    case 'dig':
      return canDig(state, rules, task.tile, task.owner);
    case 'claim':
      return canClaim(state, rules, task.tile, task.owner);
    case 'reinforce':
      return canReinforce(state, rules, task.tile, task.owner);
    case 'buildTrap':
      // La trampa sigue en pie sin terminar y el suelo sigue siendo del dueño.
      return (
        state.traps.some((t) => t.tile === task.tile && t.owner === task.owner && !t.built) &&
        isOwnGround(state, rules, task.tile, task.owner)
      );
    case 'repairTrap': {
      // La trampa sigue en pie, construida, dañada y en suelo propio.
      const trap = state.traps.find((t) => t.tile === task.tile && t.owner === task.owner);
      const max = trap ? trapMaxHp(rules, trap) : 0;
      return (
        !!trap && trap.built && trap.hp < max && isOwnGround(state, rules, task.tile, task.owner)
      );
    }
    case 'rescue':
    case 'bury':
      return isBodyTaskValid(state, rules, task);
  }
}

/** Una tarea de excavar sobre una veta es minar: se extrae oro en vez de esperar un tiempo fijo. */
export function isMining(state: MatchState, rules: Rules, task: Task): boolean {
  return task.kind === 'dig' && isVeinTerrain(rules.terrain[state.terrain[task.tile] as number]);
}

/** Segundos de trabajo para tareas con duración fija. */
export function taskSeconds(state: MatchState, rules: Rules, task: Task): number {
  const w = rules.data.global.work;
  switch (task.kind) {
    case 'dig':
      return rules.terrain[state.terrain[task.tile] as number]?.digSeconds ?? 0;
    case 'claim':
      // Neutralizar un suelo enemigo (`enemyClaimSeconds`, el doble) y después reclamarlo (`claimSeconds`).
      return state.owner[task.tile] === 0 ? w.claimSeconds : w.enemyClaimSeconds;
    case 'reinforce':
      return (
        rules.terrain[state.terrain[task.tile] as number]?.reinforceSeconds ?? w.reinforceSeconds
      );
    case 'buildTrap': {
      const trap = state.traps.find((t) => t.tile === task.tile && t.owner === task.owner);
      return rules.data.traps.find((d) => d.id === trap?.type)?.buildSeconds ?? 0;
    }
    case 'repairTrap': {
      // Reparar va por velocidad (vida por segundo): esto es solo lo que falta a ritmo normal.
      const trap = state.traps.find((t) => t.tile === task.tile && t.owner === task.owner);
      const max = trap ? trapMaxHp(rules, trap) : 0;
      return Math.max(0, max - (trap?.hp ?? max)) / w.trapRepairHpPerSecond;
    }
    // Coger a una criatura o un cadáver en brazos es instantáneo al llegar.
    case 'rescue':
    case 'bury':
      return 0;
  }
}

/** Tiles desde los que se puede trabajar la tarea: el propio tile (reclamar) o sus vecinos caminables. */
export function workTiles(state: MatchState, rules: Rules, task: Task): number[] {
  // Un muro construido no se pisa (ni su dueño): se repara desde un vecino.
  const fromNeighbors = task.kind === 'repairTrap' && sealedAt(state, task.tile);
  if (
    !fromNeighbors &&
    (task.kind === 'claim' ||
      task.kind === 'buildTrap' ||
      task.kind === 'repairTrap' ||
      task.kind === 'rescue' ||
      task.kind === 'bury')
  )
    return [task.tile];
  return neighbors4(state, task.tile).filter(
    (n) => rules.walkable[state.terrain[n] as number] && !doorBlocks(state, n, task.owner),
  );
}

/** El terreno sin reclamar del que sale este al reclamarlo (suelo reclamado → suelo neutral), si lo hay. */
function unclaimedOf(rules: Rules, terrain: number): number | undefined {
  const id = rules.terrain[terrain]?.id;
  const k = rules.terrain.findIndex(
    (d) => d.becomesOnClaim !== undefined && d.becomesOnClaim === id,
  );
  return k < 0 ? undefined : k;
}

/**
 * Aplica el resultado de una tarea terminada y la retira. Reclamar un suelo enemigo es en dos pasos: la primera vez solo
 * lo neutraliza y la tarea sigue (ver `taskSeconds`).
 */
export function completeTask(
  state: MatchState,
  rules: Rules,
  task: Task,
  events: SimEvent[],
): void {
  const i = task.tile;
  if (task.kind === 'rescue' || task.kind === 'bury') {
    // Se resuelve en imps.ts (el Imp coge el cuerpo en brazos); aquí solo se retira.
    removeTask(state, task.id);
    return;
  }
  if (task.kind === 'repairTrap') {
    // Reparar no toca el terreno: al terminar (vida completa) la tarea simplemente se retira.
    removeTask(state, task.id);
    return;
  }
  if (task.kind === 'buildTrap') {
    // Una trampa terminada no cambia el terreno ni las rutas: solo queda armada.
    const trap = state.traps.find((t) => t.tile === i && t.owner === task.owner);
    if (trap) {
      trap.built = true;
      syncDoors(state, rules); // una puerta terminada cambia las rutas
      events.push({
        type: 'trapBuilt',
        playerId: task.owner,
        trapId: trap.id,
        trap: trap.type,
        tile: i,
      });
    }
    removeTask(state, task.id);
    return;
  }
  const def = rules.terrain[state.terrain[i] as number];
  const becomes = (id: string | undefined) =>
    id === undefined ? undefined : rules.terrainIndex[id];
  if (def) {
    if (task.kind === 'dig') {
      const t = becomes(def.becomesOnDig);
      const previousOwner = state.owner[i] as number;
      if (t !== undefined) state.terrain[i] = t;
      // Derribar el muro de otro: su dueño se entera (aunque no lo vea).
      if (previousOwner !== 0 && previousOwner !== task.owner)
        events.push({ type: 'wallBreached', playerId: previousOwner, tile: i });
      state.owner[i] = 0;
      state.goldLeft[i] = 0;
      // Junto a agua o lava, el tile recién abierto se inundará en unos segundos.
      scheduleFlood(state, rules, i);
    } else if (task.kind === 'claim') {
      if (state.owner[i] !== 0) {
        // Suelo enemigo: primero se neutraliza (pierde sala, trampas y dueño, y vuelve a ser suelo sin reclamar). La
        // tarea sigue: el Imp lo reclama a continuación como cualquier suelo sin dueño.
        removeRoomTile(state, rules, i);
        state.traps = state.traps.filter((tr) => tr.tile !== i);
        syncDoors(state, rules);
        const neutral = unclaimedOf(rules, state.terrain[i] as number);
        if (neutral !== undefined) state.terrain[i] = neutral;
        state.owner[i] = 0;
        state.mapVersion++;
        events.push({ type: 'tileChanged', tile: i });
        return;
      }
      state.traps = state.traps.filter((tr) => tr.tile !== i);
      syncDoors(state, rules);
      const t = becomes(def.becomesOnClaim);
      if (t !== undefined) state.terrain[i] = t;
      state.owner[i] = task.owner;
    } else {
      const t = becomes(def.becomesOnReinforce);
      if (t !== undefined) state.terrain[i] = t;
      state.owner[i] = task.owner;
    }
  }
  state.mapVersion++;
  events.push({ type: 'tileChanged', tile: i });
  removeTask(state, task.id);
}

/**
 * Para un Imp ocioso: el suelo sin dueño más cercano pegado a territorio propio (dentro del radio de
 * work.autoClaimRadius) que nadie tiene ya como tarea.
 */
export function findAutoClaimTile(state: MatchState, rules: Rules, imp: Imp): number | null {
  const radius = rules.data.global.work.autoClaimRadius;
  const cx = Math.floor(imp.x);
  const cy = Math.floor(imp.y);
  const taken = new Set<number>();
  for (const t of state.tasks) if (t.owner === imp.owner) taken.add(t.tile);
  const { straightCost, diagonalCost } = rules.data.global.pathfinding;
  const here = tileIndex(state, cx, cy);
  let best = -1;
  let bestD = Infinity;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (!inBounds(state, x, y)) continue;
      const i = tileIndex(state, x, y);
      if (state.owner[i] !== 0 || taken.has(i)) continue;
      if (rules.terrain[state.terrain[i] as number]?.becomesOnClaim === undefined) continue;
      if (!hasOwnNeighbor(state, rules, i, imp.owner)) continue;
      const d = octile(state, here, i, straightCost, diagonalCost);
      if (d < bestD || (d === bestD && i < best)) {
        best = i;
        bestD = d;
      }
    }
  }
  return best < 0 ? null : best;
}

/**
 * Para un Imp ocioso sin nada mejor que hacer: el muro de tierra más cercano pegado a suelo propio (dentro de
 * `work.autoReinforceRadius`) que se puede reforzar a nivel 1 y que nadie tiene ya como tarea. Los muros de nivel 2 piden
 * una orden del jugador.
 */
export function findAutoReinforceTile(state: MatchState, rules: Rules, imp: Imp): number | null {
  const radius = rules.data.global.work.autoReinforceRadius;
  if (radius <= 0) return null;
  const cx = Math.floor(imp.x);
  const cy = Math.floor(imp.y);
  const taken = new Set<number>();
  for (const t of state.tasks) if (t.owner === imp.owner) taken.add(t.tile);
  const { straightCost, diagonalCost } = rules.data.global.pathfinding;
  const here = tileIndex(state, cx, cy);
  let best = -1;
  let bestD = Infinity;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (!inBounds(state, x, y)) continue;
      const i = tileIndex(state, x, y);
      if (taken.has(i) || reinforceLevelOf(rules, i, state) !== 1) continue;
      if (!canReinforce(state, rules, i, imp.owner, 1)) continue;
      const d = octile(state, here, i, straightCost, diagonalCost);
      if (d < bestD || (d === bestD && i < best)) {
        best = i;
        bestD = d;
      }
    }
  }
  return best < 0 ? null : best;
}
