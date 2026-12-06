import { trapMaxHp } from './trapStats';
import { destroyTrap } from './traps';
import { impLevelFactor, impMaxHp } from './creatureStats';
import { doorBlocks } from './doors';
import {
  carryDestination,
  deliverBody,
  pickUpBody,
  releaseBody,
  scanBodyTasks,
  syncCarried,
} from './bodies';
import { getPlayer, goldRoom, treasuryCapacity } from './economy';
import { neighbors4, octile, tileIndex, tileOfPosition, tileX, tileY } from './grid';
import { findPath } from './pathfinding';
import { nextFloat } from './rng';
import { walkDistances, type Rules } from './rules';
import {
  claimConnected,
  completeTask,
  findAutoClaimTile,
  findAutoReinforceTile,
  getTask,
  impBreakableWall,
  impWallDps,
  isMining,
  isOwnGround,
  isOwnRescue,
  isTaskValid,
  removeTask,
  setTask,
  taskPriority,
  taskSeconds,
  workTiles,
} from './tasks';
import type { Imp, MatchState, PlayerId, SimEvent, Task } from './types';

const EPS = 1e-6;
/** Cada cuántos ticks un Imp ocioso busca suelo que reclamar (solo para ahorrar CPU, no afecta al diseño). */
const AUTO_CLAIM_SCAN_TICKS = 5;

/** Suelta lo que hacía el Imp y libera su tarea. Conserva el oro que lleva. */
export function resetImp(state: MatchState, imp: Imp): void {
  const task = imp.taskId ? getTask(state, imp.taskId) : undefined;
  if (task && task.reservedBy === imp.id) task.reservedBy = 0;
  // Si llevaba a alguien en brazos, lo deja donde está.
  releaseBody(state, imp);
  imp.mode = 'idle';
  imp.goal = 'none';
  imp.taskId = 0;
  imp.path = [];
  imp.work = 0;
}

/**
 * Tras terminar una tarea o entregar oro, el Imp puede decidir holgazanear un rato: no coge trabajo y pasea despacio
 * por su territorio hasta que pase el tiempo (o lo despierten con una bofetada). Solo se sortea en estas transiciones
 * (nunca en cada tick ocioso) y con `chance` 0 no gasta números aleatorios.
 */
export function maybeLoaf(state: MatchState, rules: Rules, imp: Imp): void {
  const loaf = rules.data.global.imps.loaf;
  if (loaf.chance <= 0 || imp.carry > 0 || imp.held) return;
  if (nextFloat(state) >= loaf.chance) return;
  const seconds = loaf.minSeconds + nextFloat(state) * (loaf.maxSeconds - loaf.minSeconds);
  imp.loafUntil = state.tick + Math.max(1, Math.round(seconds * rules.data.global.tickRate));
  imp.loafTile = pickLoafTile(state, rules, imp);
  if (imp.loafTile >= 0) {
    imp.goal = 'loaf';
    imp.mode = 'needPath';
    imp.path = [];
  }
}

/**
 * Estado por defecto de un Imp sin objetivo: pasear despacio por su territorio (con pausas entre paseos). A diferencia
 * de holgazanear de verdad (`loafUntil`), no ignora el trabajo: en cuanto aparece una tarea la coge.
 */
function startIdleWander(state: MatchState, rules: Rules, imp: Imp): void {
  if (state.tick < imp.restUntil) return;
  const tile = pickLoafTile(state, rules, imp);
  if (tile < 0) {
    imp.restUntil = state.tick + restTicks(state, rules);
    return;
  }
  imp.loafTile = tile;
  imp.goal = 'loaf';
  imp.mode = 'needPath';
  imp.path = [];
}

/** Ticks de descanso entre dos paseos (al azar entre los segundos de `economy.wanderPauseSeconds`). */
function restTicks(state: MatchState, rules: Rules): number {
  const { min, max } = rules.data.economy.wanderPauseSeconds;
  return Math.max(
    1,
    Math.round((min + nextFloat(state) * (max - min)) * rules.data.global.tickRate),
  );
}

/** Un tile de suelo propio al azar dentro del radio de paseo (-1 si no hay ninguno). */
function pickLoafTile(state: MatchState, rules: Rules, imp: Imp): number {
  const radius = Math.floor(rules.data.economy.wanderRadius);
  const cx = Math.floor(imp.x);
  const cy = Math.floor(imp.y);
  const options: number[] = [];
  for (let y = Math.max(0, cy - radius); y <= Math.min(state.height - 1, cy + radius); y++)
    for (let x = Math.max(0, cx - radius); x <= Math.min(state.width - 1, cx + radius); x++) {
      const i = tileIndex(state, x, y);
      if (isOwnGround(state, rules, i, imp.owner) && state.roomAt[i] === 0) options.push(i);
    }
  if (options.length === 0) return -1;
  return options[Math.floor(nextFloat(state) * options.length)] as number;
}

/** ¿Está holgazaneando ahora mismo? */
export const isLoafing = (state: MatchState, imp: Imp): boolean => imp.loafUntil > state.tick;

/**
 * Una bofetada despierta al Imp y le borra el objetivo: deja lo que hacía (holgazanear, pasear o una tarea, que pierde
 * lo trabajado) y va directo al objetivo más cercano por camino (ver `nearestObjective`), sea cual sea su prioridad.
 * Si no hay ninguno, queda libre y elige como siempre. Si lleva oro o un cuerpo en brazos no lo suelta: termina esa
 * entrega (solo va más rápido), salvo que tenga un cuerpo cerca, que recoge antes.
 */
export function wakeImp(state: MatchState, rules: Rules, imp: Imp): void {
  if (imp.held || imp.goal === 'carry') return;
  imp.loafUntil = 0;
  imp.loafTile = -1;
  imp.restUntil = 0;
  const here = tileOfPosition(state, imp.x, imp.y);
  // Con oro encima sigue llevándolo a la Tesorería, salvo que haya un cuerpo cerca (lo entrega después).
  if (imp.carry > 0 || imp.goal === 'haul') {
    const body = nearestBodyTask(state, rules, imp, here, rules.data.global.slap.taskRadiusTiles);
    if (body) takeBodyTask(state, imp, body);
    return;
  }
  // La tarea que tenía vuelve a estar libre para que entre en la elección (si sigue siendo la más cercana, la retoma).
  const current = imp.taskId ? getTask(state, imp.taskId) : undefined;
  if (current && current.reservedBy === imp.id) current.reservedBy = 0;
  const best = nearestObjective(state, rules, imp, here);
  resetImp(state, imp);
  if (best) takeTask(state, imp, best);
}

/**
 * El objetivo más cercano por camino desde `from` para un Imp recién soltado o abofeteado, sin mirar prioridades:
 * cualquier tarea suya libre (excavar, minar, reclamar, reforzar, trampas) o un cuerpo a `slap.taskRadiusTiles` o
 * menos. También vale una que ya tenga otro Imp si ese aún no ha empezado a trabajarla y está más lejos de ella
 * (en línea recta) que este por camino: se la quita. A igual distancia gana el cuerpo, luego la de mejor prioridad y
 * luego la de menor id. Ignora las que no tienen camino y las de minar sin sitio en la Tesorería.
 */
export function nearestObjective(
  state: MatchState,
  rules: Rules,
  imp: Imp,
  from: number,
): Task | undefined {
  const player = state.players.find((p) => p.id === imp.owner);
  if (!player) return undefined;
  const hasRoom = goldRoom(state, rules, player) > EPS;
  const bodyRadius = rules.data.global.slap.taskRadiusTiles;
  const fx = from % state.width;
  const fy = Math.floor(from / state.width);
  const dist = walkDistances(state, rules, from, imp.owner);
  let best: Task | undefined;
  let bestKey: [number, number, number, number] | undefined;
  for (const t of state.tasks) {
    if (t.owner !== imp.owner || t.blockedVersion === state.mapVersion) continue;
    const body = t.kind === 'rescue' || t.kind === 'bury';
    if (!body && isMining(state, rules, t) && !hasRoom) continue;
    if (t.kind === 'claim' && !claimConnected(state, rules, t.tile, t.owner)) continue;
    const tx = t.tile % state.width;
    const ty = Math.floor(t.tile / state.width);
    if (body && Math.hypot(tx - fx, ty - fy) > bodyRadius + EPS) continue;
    const work = body ? [t.tile] : workTiles(state, rules, t);
    if (work.length === 0) continue;
    const d = Math.min(...work.map((w) => dist[w] as number));
    if (!Number.isFinite(d)) continue;
    if (t.reservedBy !== 0 && t.reservedBy !== imp.id) {
      const other = state.imps.find((i) => i.id === t.reservedBy);
      if (other) {
        if (other.mode === 'working' || other.goal === 'carry') continue;
        if (Math.hypot(other.x - (tx + 0.5), other.y - (ty + 0.5)) <= d) continue;
      }
    }
    const key: [number, number, number, number] = [d, body ? 0 : 1, taskPriority(t, state), t.id];
    let better = !bestKey;
    for (let k = 0; !better && bestKey && k < 4; k++) {
      if (key[k]! < bestKey[k]!) better = true;
      else if (key[k]! > bestKey[k]!) break;
    }
    if (better) {
      best = t;
      bestKey = key;
    }
  }
  return best;
}

/** Empieza una tarea; si la tenía otro Imp, este la deja y elige otra. */
function takeTask(state: MatchState, imp: Imp, task: Task): void {
  if (task.kind === 'rescue' || task.kind === 'bury') {
    takeBodyTask(state, imp, task);
    return;
  }
  if (task.reservedBy !== 0 && task.reservedBy !== imp.id) {
    const other = state.imps.find((i) => i.id === task.reservedBy);
    task.reservedBy = 0;
    if (other) resetImp(state, other);
  }
  startTask(imp, task);
}

/**
 * La tarea de cuerpo (salvar o enterrar) más prioritaria y luego más cercana por camino a `radius` tiles o menos de
 * `from`: libre, o reservada por otro Imp que aún no lo lleva en brazos y está más lejos del cuerpo que `from`.
 */
function nearestBodyTask(
  state: MatchState,
  rules: Rules,
  imp: Imp,
  from: number,
  radius: number,
): Task | undefined {
  const fx = from % state.width;
  const fy = Math.floor(from / state.width);
  let dist: ArrayLike<number> | undefined;
  let best: Task | undefined;
  let bestKey: [number, number, number] | undefined;
  for (const t of state.tasks) {
    if (t.owner !== imp.owner || (t.kind !== 'rescue' && t.kind !== 'bury')) continue;
    const tx = t.tile % state.width;
    const ty = Math.floor(t.tile / state.width);
    const near = Math.hypot(tx - fx, ty - fy);
    if (near > radius + EPS) continue;
    if (t.reservedBy !== 0 && t.reservedBy !== imp.id) {
      const other = state.imps.find((i) => i.id === t.reservedBy);
      if (other && other.goal === 'carry') continue;
      if (other && Math.hypot(other.x - (tx + 0.5), other.y - (ty + 0.5)) <= near) continue;
    }
    dist ??= walkDistances(state, rules, from, imp.owner);
    const d = dist[t.tile] as number;
    if (!Number.isFinite(d)) continue;
    const key: [number, number, number] = [taskPriority(t, state), d, t.id];
    if (
      !bestKey ||
      key[0] < bestKey[0] ||
      (key[0] === bestKey[0] &&
        (key[1] < bestKey[1] || (key[1] === bestKey[1] && key[2] < bestKey[2])))
    ) {
      best = t;
      bestKey = key;
    }
  }
  return best;
}

/** El Imp deja lo que hacía (conserva el oro) y va a por el cuerpo; si otro Imp lo tenía reservado, lo libera. */
function takeBodyTask(state: MatchState, imp: Imp, task: Task): void {
  if (task.reservedBy !== 0 && task.reservedBy !== imp.id) {
    const other = state.imps.find((i) => i.id === task.reservedBy);
    task.reservedBy = 0;
    if (other) resetImp(state, other);
  }
  resetImp(state, imp);
  imp.loafUntil = 0;
  imp.loafTile = -1;
  startTask(imp, task);
}

/**
 * Salvar a una criatura propia derrotada es lo primero: si nadie va a por ella, el Imp más cercano por camino que no
 * lleve ya un cuerpo deja lo que hacía (aunque holgazanee o lleve oro, que conserva) y va a por ella.
 */
function dispatchOwnRescues(state: MatchState, rules: Rules): void {
  for (const t of state.tasks) {
    if (t.reservedBy !== 0 || t.blockedVersion === state.mapVersion || !isOwnRescue(state, t))
      continue;
    const dist = walkDistances(state, rules, t.tile, t.owner);
    let best: Imp | undefined;
    let bestD = Infinity;
    for (const imp of state.imps) {
      if (imp.owner !== t.owner || imp.held || imp.goal === 'carry') continue;
      if (state.tick < imp.stunUntil) continue;
      // Ya va a salvar a otra criatura propia: no la cambia.
      const cur = imp.taskId ? getTask(state, imp.taskId) : undefined;
      if (cur && isOwnRescue(state, cur)) continue;
      const d = dist[tileOfPosition(state, imp.x, imp.y)] as number;
      if (d < bestD - EPS) {
        best = imp;
        bestD = d;
      }
    }
    if (best) takeBodyTask(state, best, t);
  }
}

function startHaul(imp: Imp): void {
  imp.goal = 'haul';
  imp.mode = 'needPath';
  imp.path = [];
}

function startTask(imp: Imp, task: Task): void {
  imp.loafTile = -1;
  task.reservedBy = imp.id;
  imp.taskId = task.id;
  imp.goal = 'task';
  imp.mode = 'needPath';
  imp.path = [];
  imp.work = 0;
}

/** Paso 3 del tick: los Imps ociosos eligen qué hacer (llevar oro > cuerpos > el trabajo más cercano). */
export function assignTasks(state: MatchState, rules: Rules): void {
  const carryMax = rules.data.economy.impCarryGold;

  // Limpia tareas que ya no tienen sentido (otro jugador reclamó el tile, ya está excavado...).
  for (const t of state.tasks.slice()) {
    if (!isTaskValid(state, rules, t)) removeTask(state, t.id);
  }
  // Toda trampa propia dañada pide reparación (una tarea por tile; los Imps la atienden por prioridad).
  for (const trap of state.traps) {
    if (!trap.built || state.tasks.some((k) => k.tile === trap.tile && k.owner === trap.owner))
      continue;
    const max = trapMaxHp(rules, trap);
    if (trap.hp < max && state.players.some((p) => p.id === trap.owner && !p.eliminated))
      setTask(state, trap.owner, 'repairTrap', trap.tile);
  }

  // Criaturas derrotadas y cadáveres a la vista: tareas para llevárselos.
  scanBodyTasks(state, rules);
  dispatchOwnRescues(state, rules);

  for (const player of state.players) {
    if (player.eliminated) continue;
    const capacity = treasuryCapacity(state, rules, player.id);
    for (const imp of state.imps) {
      if (imp.owner !== player.id || imp.held) continue;
      // Holgazanea de verdad: ni coge trabajo ni reclama suelo hasta que pase su tiempo (o lo abofeteen).
      if (isLoafing(state, imp)) continue;
      // Libre, o paseando sin objetivo (eso no impide coger trabajo en cuanto lo haya).
      const strolling = imp.goal === 'loaf';
      if (imp.mode !== 'idle' && !strolling) continue;

      if (imp.carry > 0 && capacity > 0 && imp.haulBlockedVersion !== state.mapVersion) {
        startHaul(imp);
        continue;
      }

      const here = tileOfPosition(state, imp.x, imp.y);
      const hasRoom = goldRoom(state, rules, player) > EPS && imp.carry < carryMax - EPS;
      // El trabajo pendiente más cercano por camino (así reclama y excava en cadena): los cuerpos van antes y, a igual
      // distancia, la prioridad desempata (reclamar antes que excavar). Las distancias se calculan solo si hay algo.
      let dist: Float64Array | undefined;
      let best: Task | undefined;
      let bestKey: [number, number, number, number] | undefined;
      for (const t of state.tasks) {
        if (t.owner !== player.id || t.reservedBy !== 0 || t.blockedVersion === state.mapVersion)
          continue;
        if (isMining(state, rules, t) && !hasRoom) continue;
        const body = t.kind === 'rescue' || t.kind === 'bury';
        // Con oro encima no coge cuerpos: primero lo entrega.
        if (body && imp.carry > 0) continue;
        // Reclamar espera a que el tile toque suelo propio.
        if (t.kind === 'claim' && !claimConnected(state, rules, t.tile, t.owner)) continue;
        // Sin ningún suelo caminable pegado todavía (pasillo marcado de una vez): espera su turno.
        const work = workTiles(state, rules, t);
        if (work.length === 0) continue;
        dist ??= walkDistances(state, rules, here, imp.owner);
        let d = Infinity;
        for (const w of work) d = Math.min(d, dist[w] as number);
        // Sin camino desde aquí: se aparta hasta que cambie el mapa (igual que cuando falla la ruta).
        if (!Number.isFinite(d)) {
          t.blockedVersion = state.mapVersion;
          continue;
        }
        const key: [number, number, number, number] = [
          body ? 0 : 1,
          d,
          taskPriority(t, state),
          t.id,
        ];
        if (better(key, bestKey)) {
          best = t;
          bestKey = key;
        }
      }
      // Suelo sin dueño pegado al propio (reclamar sin marca) si queda más cerca que cualquier tarea no urgente.
      if (
        (!bestKey || bestKey[0] === 1) &&
        imp.autoBlockedVersion !== state.mapVersion &&
        (best !== undefined || (state.tick + imp.id) % AUTO_CLAIM_SCAN_TICKS === 0)
      ) {
        const tile = findAutoClaimTile(state, rules, imp);
        if (tile === null) imp.autoBlockedVersion = state.mapVersion;
        else {
          dist ??= walkDistances(state, rules, here, imp.owner);
          const d = dist[tile] as number;
          if (Number.isFinite(d) && (!bestKey || d < bestKey[1] - EPS)) {
            startTask(imp, setTask(state, player.id, 'claim', tile, true, imp.id));
            continue;
          }
          if (!bestKey && !Number.isFinite(d)) imp.autoBlockedVersion = state.mapVersion;
        }
      }
      if (best) {
        startTask(imp, best);
        continue;
      }
      // Sin trabajo ni suelo que reclamar: refuerza el muro de tierra más cercano pegado al suelo propio.
      if ((state.tick + imp.id) % AUTO_CLAIM_SCAN_TICKS === 0) {
        const wall = findAutoReinforceTile(state, rules, imp);
        if (wall !== null) {
          const reach = (dist ??= walkDistances(state, rules, here, imp.owner));
          const near = neighbors4(state, wall).some((n) => Number.isFinite(reach[n] as number));
          if (near) {
            startTask(imp, setTask(state, player.id, 'reinforce', wall, true, imp.id));
            continue;
          }
        }
      }
      // Sin nada que hacer: su estado por defecto es pasear (despacio, con pausas).
      if (!strolling && imp.mode === 'idle' && imp.goal === 'none' && imp.carry === 0)
        startIdleWander(state, rules, imp);
    }
  }
}

/** ¿La clave `a` va antes que `b` (orden lexicográfico; sin `b`, sí)? */
function better(a: readonly number[], b: readonly number[] | undefined): boolean {
  if (!b) return true;
  for (let k = 0; k < a.length; k++) {
    if (a[k]! < b[k]!) return true;
    if (a[k]! > b[k]!) return false;
  }
  return false;
}

/** Calcula la ruta del Imp a su destino. Devuelve false si no hay ninguna. */
function computePath(state: MatchState, rules: Rules, imp: Imp): boolean {
  const { straightCost, diagonalCost } = rules.data.global.pathfinding;
  const start = tileOfPosition(state, imp.x, imp.y);
  const terrainWalkable = (i: number) => rules.walkable[state.terrain[i] as number] === true;
  // Una puerta ajena le cierra el paso (la propia, no).
  const walkable = (i: number) => terrainWalkable(i) && !doorBlocks(state, i, imp.owner);
  let isGoal: (i: number) => boolean;
  let heuristic: (i: number) => number = () => 0;

  if (imp.goal === 'carry') {
    // Lleva un cuerpo: a la Guarida, la Cámara de tortura o el Cementerio, según de quién y de qué sea.
    const dest = carryDestination(state, rules, imp);
    if (dest.size === 0) return false;
    isGoal = (i) => dest.has(i);
  } else if (imp.goal === 'loaf') {
    if (imp.loafTile < 0) return false;
    const target = imp.loafTile;
    isGoal = (i) => i === target;
    heuristic = (i) => octile(state, i, target, straightCost, diagonalCost);
  } else if (imp.goal === 'haul') {
    const treasuries = new Set<number>();
    for (const r of state.rooms) {
      if (r.owner === imp.owner && rules.roomDefs[r.type]?.goldCapacityPerTile !== undefined)
        treasuries.add(r.id);
    }
    isGoal = (i) => treasuries.has(state.roomAt[i] as number);
  } else {
    const task = getTask(state, imp.taskId);
    if (!task) return false;
    const goals = new Set(workTiles(state, rules, task));
    if (goals.size === 0) return false;
    isGoal = (i) => goals.has(i);
    // Los destinos están a 1 tile (recto) del tile de la tarea, salvo reclamar, que es el propio tile.
    const slack =
      task.kind === 'claim' || task.kind === 'buildTrap' || task.kind === 'repairTrap'
        ? 0
        : straightCost;
    heuristic = (i) => Math.max(0, octile(state, i, task.tile, straightCost, diagonalCost) - slack);
  }

  // El tile de salida solo mira el terreno: si le construyen una puerta ajena encima, que pueda salir.
  if (!terrainWalkable(start)) return false;
  const path = findPath({
    width: state.width,
    height: state.height,
    walkable,
    start,
    isGoal,
    heuristic,
    straightCost,
    diagonalCost,
  });
  if (!path) return false;
  imp.path = path;
  imp.pathVersion = state.mapVersion;
  imp.mode = 'moving';
  return true;
}

function deposit(state: MatchState, rules: Rules, imp: Imp, events: SimEvent[]): void {
  const player = getPlayer(state, imp.owner);
  if (!player) return;
  const room = Math.max(0, treasuryCapacity(state, rules, player.id) - player.gold);
  const amount = Math.min(imp.carry, room);
  player.gold += amount;
  imp.carry = 0;
  if (amount > 0)
    events.push({ type: 'goldDeposited', playerId: player.id, impId: imp.id, amount });
}

function arrive(state: MatchState, rules: Rules, imp: Imp, events: SimEvent[]): void {
  if (imp.goal === 'haul') {
    deposit(state, rules, imp, events);
    resetImp(state, imp);
    maybeLoaf(state, rules, imp);
    return;
  }
  if (imp.goal === 'carry') {
    // Llegó con el cuerpo: lo deja (recuperar, convertir o enterrar) y la tarea termina.
    const task = getTask(state, imp.taskId);
    if (deliverBody(state, rules, imp, events)) {
      if (task) removeTask(state, task.id);
      imp.taskId = 0;
      resetImp(state, imp);
      maybeLoaf(state, rules, imp);
    } else {
      if (task) task.blockedVersion = state.mapVersion;
      resetImp(state, imp);
    }
    return;
  }
  if (imp.goal === 'loaf') {
    // Llegó a donde iba a pasear: se queda ahí quieto (hasta que se le pase la holgazanería o termine su pausa).
    imp.loafTile = -1;
    resetImp(state, imp);
    if (!isLoafing(state, imp)) imp.restUntil = state.tick + restTicks(state, rules);
    return;
  }
  imp.mode = 'working';
  imp.work = 0;
}

function move(state: MatchState, rules: Rules, imp: Imp): void {
  // Tras una bofetada anda más rápido (mismo bono que trabaja); holgazaneando pasea despacio.
  const slap = state.tick < imp.slapUntil ? 1 + rules.data.global.slap.workSpeedBonus : 1;
  const loaf = imp.goal === 'loaf' ? rules.data.global.imps.loaf.speedFactor : 1;
  // Cuanto más nivel, más rápido anda.
  const level = impLevelFactor(rules, imp, 'speedPerLevel');
  let left = rules.imp.base.speed * rules.dt * slap * loaf * level;
  while (left > 0 && imp.path.length > 0) {
    const next = imp.path[0] as number;
    const tx = tileX(state, next) + 0.5;
    const ty = tileY(state, next) + 0.5;
    const dx = tx - imp.x;
    const dy = ty - imp.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= left) {
      imp.x = tx;
      imp.y = ty;
      left -= d;
      imp.path.shift();
    } else {
      imp.x += (dx / d) * left;
      imp.y += (dy / d) * left;
      left = 0;
    }
  }
}

/**
 * Experiencia del Imp por trabajar `seconds`: al llenar la de su nivel sube (hasta el máximo) y gana vida máxima; la vida
 * que tenía sube lo mismo.
 */
export function gainImpXp(
  state: MatchState,
  rules: Rules,
  imp: Imp,
  seconds: number,
  events: SimEvent[],
): void {
  const lv = rules.data.global.imps.leveling;
  if (imp.level >= lv.maxLevel) return;
  imp.xp += lv.xpPerWorkSecond * seconds;
  while (imp.level < lv.maxLevel && imp.xp >= lv.xpPerLevel * imp.level - EPS) {
    imp.xp -= lv.xpPerLevel * imp.level;
    const before = impMaxHp(rules, imp);
    imp.level++;
    imp.hp += impMaxHp(rules, imp) - before;
    events.push({
      type: 'impLevelUp',
      playerId: imp.owner,
      impId: imp.id,
      level: imp.level,
      x: imp.x,
      y: imp.y,
    });
  }
  if (imp.level >= lv.maxLevel) imp.xp = 0;
}

function work(state: MatchState, rules: Rules, imp: Imp, task: Task, events: SimEvent[]): void {
  const player = getPlayer(state, imp.owner);
  if (!player) return;
  gainImpXp(state, rules, imp, rules.dt, events);
  // Tras una bofetada trabaja y mina más rápido (el mismo bono que las criaturas).
  // Cuanto más nivel, más rápido trabaja.
  const speed =
    (state.tick < imp.slapUntil ? 1 + rules.data.global.slap.workSpeedBonus : 1) *
    impLevelFactor(rules, imp, 'workPerLevel');

  if (task.kind === 'rescue' || task.kind === 'bury') {
    // Llegó al cuerpo: lo coge en brazos y lo lleva a donde toca (la tarea sigue reservada hasta entregarlo).
    if (pickUpBody(state, rules, imp, task)) {
      imp.goal = 'carry';
      imp.mode = 'needPath';
      imp.path = [];
      imp.work = 0;
    } else {
      removeTask(state, task.id);
      imp.taskId = 0;
      resetImp(state, imp);
    }
    return;
  }

  // Golpea un muro de obsidiana enemigo hasta romperlo.
  if (task.kind === 'dig') {
    const wall = impBreakableWall(state, rules, task.tile, imp.owner);
    if (wall) {
      const dps = impWallDps(rules, wall.type);
      const dmg = dps * rules.dt * speed;
      wall.hp -= dmg;
      // Un aviso de golpe por segundo (para la barra, el sonido y la alerta del dueño), no uno por tick.
      if ((state.tick + imp.id) % rules.data.global.tickRate === 0)
        events.push({
          type: 'hit',
          attackerOwner: imp.owner,
          targetOwner: wall.owner,
          targetKind: 'trap',
          damage: Math.round(dps),
          x: (wall.tile % state.width) + 0.5,
          y: Math.floor(wall.tile / state.width) + 0.5,
        });
      if (wall.hp <= 0) {
        destroyTrap(state, rules, wall, events);
        removeTask(state, task.id);
        imp.taskId = 0;
        resetImp(state, imp);
      }
      return;
    }
  }

  if (isMining(state, rules, task)) {
    const carryMax = rules.data.economy.impCarryGold;
    const rate = rules.data.economy.miningGoldPerSecond * rules.dt * speed;
    // Una veta infinita (diamantes) no se agota: no se descuenta nada y la tarea sigue hasta que se desmarque.
    const infinite = rules.terrain[state.terrain[task.tile] as number]?.infinite === true;
    const left = infinite ? Infinity : (state.goldLeft[task.tile] as number);
    const take = Math.min(rate, left, carryMax - imp.carry, goldRoom(state, rules, player));
    if (take > EPS) {
      imp.carry += take;
      if (!infinite) state.goldLeft[task.tile] = left - take;
    }
    if (!infinite && (state.goldLeft[task.tile] as number) <= EPS) {
      completeTask(state, rules, task, events);
      imp.taskId = 0;
      imp.goal = 'none';
      imp.mode = 'idle';
      imp.work = 0;
      maybeLoaf(state, rules, imp);
    } else if (imp.carry >= carryMax - EPS || take <= EPS) {
      // Carga llena (o la Tesorería no admite más): suelta la veta para que otro Imp tome el relevo
      // mientras este lleva el oro. La reserva dura solo mientras se mina.
      const canHaul = imp.carry > 0 && imp.haulBlockedVersion !== state.mapVersion;
      resetImp(state, imp);
      if (canHaul) startHaul(imp);
    }
    return;
  }

  if (task.kind === 'repairTrap') {
    // Reparar va por vida por segundo (con el bono de bofetada), hasta la vida máxima de la trampa.
    const trap = state.traps.find((t) => t.tile === task.tile && t.owner === task.owner);
    const max = trap ? trapMaxHp(rules, trap) : 0;
    if (trap)
      trap.hp = Math.min(
        max,
        trap.hp + rules.data.global.work.trapRepairHpPerSecond * rules.dt * speed,
      );
    if (!trap || trap.hp >= max - EPS) {
      if (trap) trap.hp = max;
      completeTask(state, rules, task, events);
      imp.taskId = 0;
      imp.goal = 'none';
      imp.mode = 'idle';
      imp.work = 0;
      maybeLoaf(state, rules, imp);
    }
    return;
  }

  imp.work += rules.dt * speed;
  if (imp.work >= taskSeconds(state, rules, task) - EPS) {
    completeTask(state, rules, task, events);
    // Suelo enemigo recién neutralizado: la tarea sigue y el Imp empieza a reclamarlo sin moverse.
    if (getTask(state, task.id)) {
      imp.work = 0;
      return;
    }
    imp.taskId = 0;
    imp.goal = 'none';
    imp.mode = 'idle';
    imp.work = 0;
    maybeLoaf(state, rules, imp);
  }
}

/** Paso 6 del tick para los Imps: rutas (con límite por jugador), movimiento y trabajo. */
export function updateImps(
  state: MatchState,
  rules: Rules,
  events: SimEvent[],
  budgets: Map<PlayerId, number>,
): void {
  for (const imp of state.imps) {
    if (imp.held) continue;
    // Aturdido por una inundación: ni se mueve ni trabaja.
    if (state.tick < imp.stunUntil) continue;
    // Con un cuerpo en brazos: sigue valiendo mientras la criatura o el cadáver siga siendo suyo.
    if (imp.goal === 'carry') {
      const task = getTask(state, imp.taskId);
      if (!task || !isTaskValid(state, rules, task)) {
        if (task) removeTask(state, task.id);
        imp.taskId = 0;
        resetImp(state, imp);
      }
    }
    // ¿Sigue siendo válida su tarea?
    if (imp.goal === 'task') {
      const task = getTask(state, imp.taskId);
      if (!task || !isTaskValid(state, rules, task)) {
        if (task) removeTask(state, task.id);
        resetImp(state, imp);
      } else if (task.kind === 'claim' && !claimConnected(state, rules, task.tile, task.owner)) {
        // Se quedó sin suelo propio al lado (se lo reclamó otro): la marca sigue, el Imp la suelta y espera.
        resetImp(state, imp);
      }
    }

    if (imp.mode === 'moving' && imp.pathVersion !== state.mapVersion) imp.mode = 'needPath';

    if (imp.mode === 'needPath') {
      const budget = budgets.get(imp.owner) ?? 0;
      if (budget <= 0) continue;
      budgets.set(imp.owner, budget - 1);
      if (!computePath(state, rules, imp)) {
        if (imp.goal === 'haul') {
          imp.haulBlockedVersion = state.mapVersion;
        } else if (imp.goal === 'loaf') {
          // No llega a donde quería pasear: descansa un poco antes de elegir otro sitio.
          imp.restUntil = state.tick + restTicks(state, rules);
        } else {
          const task = getTask(state, imp.taskId);
          if (task) {
            if (task.auto) removeTask(state, task.id);
            else task.blockedVersion = state.mapVersion;
          }
          if (task?.auto) imp.autoBlockedVersion = state.mapVersion;
        }
        resetImp(state, imp);
        continue;
      }
    }

    if (imp.mode === 'moving') {
      move(state, rules, imp);
      // Lo que lleva en brazos se mueve con él.
      if (imp.carryKind !== 'none') syncCarried(state, imp);
      if (imp.path.length === 0) arrive(state, rules, imp, events);
    }

    if (imp.mode === 'working') {
      const task = getTask(state, imp.taskId);
      if (!task) resetImp(state, imp);
      else work(state, rules, imp, task, events);
    }
  }
}

/**
 * Suelta un Imp de la mano en un tile: va al objetivo más cercano por camino a ese tile (`nearestObjective`: una
 * tarea marcada o un cuerpo), sin importar su prioridad habitual. Si lleva oro, primero lo entrega (salvo que tenga un
 * cuerpo cerca), y si no hay nada, sigue su vida normal desde ahí (por ejemplo reclamando suelo cercano sin dueño).
 */
export function dropImp(state: MatchState, rules: Rules, imp: Imp, tile: number): void {
  imp.held = false;
  imp.x = (tile % state.width) + 0.5;
  imp.y = Math.floor(tile / state.width) + 0.5;
  // Soltarlo en la mano también lo despierta si holgazaneaba.
  imp.loafUntil = 0;
  imp.loafTile = -1;
  resetImp(state, imp);
  if (imp.carry > 0) {
    // Con oro, solo un cuerpo cercano le hace desviarse (va a por él y entrega el oro después).
    const body = nearestBodyTask(state, rules, imp, tile, rules.data.global.slap.taskRadiusTiles);
    if (body) takeBodyTask(state, imp, body);
    return;
  }
  const best = nearestObjective(state, rules, imp, tile);
  if (best) takeTask(state, imp, best);
}

/**
 * La tarea libre de este Imp que menos hay que andar desde `from` (rodeando muros, no en línea recta; a igual
 * distancia, la de mejor prioridad y luego la de menor id; con `byPriority`, al revés). Ignora las que no tienen camino y las de minar sin sitio en
 * la Tesorería.
 */
export function nearestTaskByWalk(
  state: MatchState,
  rules: Rules,
  imp: Imp,
  from: number,
  /** Primero la prioridad de la tarea y luego la distancia (la bofetada); sin él, primero la distancia. */
  byPriority = false,
  /** Solo tareas cuyo tile está a esta distancia en línea recta (en tiles) o menos. */
  radius = Infinity,
): Task | undefined {
  const fx = from % state.width;
  const fy = Math.floor(from / state.width);
  const player = state.players.find((p) => p.id === imp.owner);
  if (!player) return undefined;
  const hasRoom = goldRoom(state, rules, player) > EPS;
  const dist = walkDistances(state, rules, from, imp.owner);
  let best: Task | undefined;
  let bestKey: [number, number, number] | undefined;
  for (const t of state.tasks) {
    if (t.owner !== imp.owner || t.reservedBy !== 0 || t.blockedVersion === state.mapVersion)
      continue;
    if (isMining(state, rules, t) && !hasRoom) continue;
    if (radius !== Infinity) {
      const dx = (t.tile % state.width) - fx;
      const dy = Math.floor(t.tile / state.width) - fy;
      if (dx * dx + dy * dy > radius * radius + EPS) continue;
    }
    const work = workTiles(state, rules, t);
    if (work.length === 0) continue;
    const d = Math.min(...work.map((w) => dist[w] as number));
    // Si no hay camino hasta ella, no se elige (el Imp se quedaría parado frente a una pared).
    if (!Number.isFinite(d)) continue;
    const key: [number, number, number] = byPriority
      ? [taskPriority(t, state), d, t.id]
      : [d, taskPriority(t, state), t.id];
    if (
      !bestKey ||
      key[0] < bestKey[0] ||
      (key[0] === bestKey[0] &&
        (key[1] < bestKey[1] || (key[1] === bestKey[1] && key[2] < bestKey[2])))
    ) {
      best = t;
      bestKey = key;
    }
  }
  return best;
}
