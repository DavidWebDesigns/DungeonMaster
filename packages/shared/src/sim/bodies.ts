/**
 * Criaturas derrotadas y cadáveres.
 *
 * Una criatura que se queda sin vida no muere al instante: queda **derrotada y aturdida** durante `downed.seconds`. En ese
 * tiempo un Imp puede llevársela en brazos: a la Guarida si es de su dueño (se recupera) o a la Cámara de tortura si es
 * enemiga. Allí queda prisionera `prisonSeconds`; después se convierte en aliada con `convertChance` (con su cama en la
 * Guarida) o, si no, muere dando oro y deja un cadáver. Si nadie la salva muere y deja un cadáver, que los Imps llevan
 * al Cementerio antes de que se pudra; un minuto después de enterrado se levanta como Esqueleto, y cada cierto número de
 * Esqueletos el Cementerio invoca además un Vampiro.
 */
import { passive } from './abilities';
import { creatureMaxHp, creatureWage } from './creatureStats';
import { goldRoom } from './economy';
import { assignBed } from './lairs';
import { removeCreature } from './needs';
import { hasPopulationRoom, newCreature } from './portal';
import { isVisible } from './fog';
import { nextFloat } from './rng';
import { secondsToTicks, type Rules } from './rules';
import type { Corpse, Creature, Imp, MatchState, PlayerId, SimEvent, Task } from './types';

/** ¿Está derrotada y aturdida (con la vida a 0 pero aún sin morir)? */
export const isDowned = (c: Pick<Creature, 'downedUntil'>): boolean => c.downedUntil > 0;

const findImp = (state: MatchState, id: number): Imp | undefined =>
  state.imps.find((i) => i.id === id);

const roomTilesOf = (state: MatchState, owner: PlayerId, type: string): number[] => {
  const out: number[] = [];
  for (const r of state.rooms) if (r.owner === owner && r.type === type) out.push(...r.tiles);
  return out;
};

const hasRoom = (state: MatchState, owner: PlayerId, type: string): boolean =>
  state.rooms.some((r) => r.owner === owner && r.type === type);

/** Tipo de la sala del captor donde está la prisionera ('prison' o 'tortureChamber'); undefined si ya no está en una. */
export function jailOf(state: MatchState, c: Creature): string | undefined {
  if (c.prisonerOf === 0) return undefined;
  const tile = Math.floor(c.y) * state.width + Math.floor(c.x);
  const room = state.rooms.find((r) => r.id === state.roomAt[tile] && r.owner === c.prisonerOf);
  return room && (room.type === 'prison' || room.type === 'tortureChamber') ? room.type : undefined;
}

/** Celdas libres en las Prisiones del jugador (`prisonersPerTile` por tile, menos las presas que ya hay). */
export function prisonFreeCells(state: MatchState, rules: Rules, owner: PlayerId): number {
  const perTile = rules.roomDefs['prison']?.prisonersPerTile ?? 0;
  const cells = roomTilesOf(state, owner, 'prison').length * perTile;
  if (cells === 0) return 0;
  let used = 0;
  for (const c of state.creatures)
    if (c.prisonerOf === owner && jailOf(state, c) === 'prison') used++;
  return Math.max(0, Math.floor(cells - used));
}

/**
 * Para el jugador, ¿a dónde se lleva esta criatura derrotada? La Guarida si es suya; si es enemiga, la Prisión mientras
 * le queden celdas libres y, si no, la Cámara de tortura.
 */
export function rescueRoomType(
  state: MatchState,
  rules: Rules,
  c: Pick<Creature, 'owner'>,
  player: PlayerId,
): string {
  if (c.owner === player) return 'lair';
  return prisonFreeCells(state, rules, player) > 0 ? 'prison' : 'tortureChamber';
}

/** Deja de estar en brazos: el cuerpo queda donde está. */
export function releaseBody(state: MatchState, imp: Imp): void {
  if (imp.carryKind === 'creature') {
    const c = state.creatures.find((k) => k.id === imp.carryId);
    if (c && c.carriedBy === imp.id) c.carriedBy = 0;
  } else if (imp.carryKind === 'corpse') {
    const b = state.corpses.find((k) => k.id === imp.carryId);
    if (b && b.carriedBy === imp.id) b.carriedBy = 0;
  }
  imp.carryKind = 'none';
  imp.carryId = 0;
}

/** Un cadáver nuevo de una criatura que acaba de morir. */
function makeCorpse(state: MatchState, c: Creature, x: number, y: number): Corpse {
  const corpse: Corpse = {
    id: state.nextCorpseId++,
    type: c.type,
    level: c.level,
    origin: c.owner,
    x,
    y,
    carriedBy: 0,
    buriedIn: 0,
    riseAt: 0,
    born: state.tick,
  };
  state.corpses.push(corpse);
  return corpse;
}

/** Una criatura sin vida pasa al estado derrotada: aturdida y a la espera de que un Imp la lleve (o de morir). */
export function enterDowned(
  state: MatchState,
  rules: Rules,
  c: Creature,
  events: SimEvent[],
): void {
  const seconds = rules.data.global.downed.seconds;
  c.hp = 0;
  c.downedUntil = state.tick + Math.max(1, secondsToTicks(rules, seconds));
  c.carriedBy = 0;
  c.statuses = [];
  c.goal = 'none';
  c.mode = 'idle';
  c.path = [];
  c.actTimer = 0;
  c.targetKind = 'none';
  c.targetId = 0;
  c.assaultKind = 'none';
  c.assaultId = 0;
  c.doorTarget = -1;
  c.blocked = {};
  events.push({
    type: 'creatureDowned',
    playerId: c.owner,
    creatureId: c.id,
    x: c.x,
    y: c.y,
    seconds,
  });
}

/**
 * Muere de verdad (se acabó el tiempo derrotada, o `downed.seconds` es 0). Si el Vampiro puede volver, se programa su
 * regreso y no deja cadáver; si no, deja un cadáver donde cayó.
 */
export function dieDowned(
  state: MatchState,
  rules: Rules,
  c: Creature,
  events: SimEvent[],
  cause: 'combat' | 'spell' | 'tortured' | 'lava' | 'starvation',
): void {
  // Si un Imp la llevaba en brazos, lo deja libre.
  if (c.carriedBy) {
    const imp = findImp(state, c.carriedBy);
    if (imp) {
      imp.carryKind = 'none';
      imp.carryId = 0;
      imp.goal = 'none';
      imp.mode = 'idle';
      imp.path = [];
      imp.taskId = 0;
    }
  }
  for (const t of state.tasks.filter((k) => k.kind === 'rescue' && k.bodyId === c.id))
    state.tasks = state.tasks.filter((k) => k.id !== t.id);
  const un = passive(rules, c, 'undying');
  let reviving = false;
  if (
    un &&
    c.level > un.effect.levelLoss &&
    state.rooms.some((r) => r.owner === c.owner && r.type === un.effect.requiresRoom)
  ) {
    state.revives.push({
      owner: c.owner,
      type: c.type,
      level: c.level - un.effect.levelLoss,
      at: state.tick + Math.round(un.effect.reviveSeconds * rules.data.global.tickRate),
    });
    reviving = true;
  }
  // Huesos frágiles: estalla y desaparece sin dejar cadáver.
  const shatters = passive(rules, c, 'shatter') !== undefined;
  if (shatters)
    events.push({
      type: 'creatureShattered',
      playerId: c.owner,
      creatureId: c.id,
      x: c.x,
      y: c.y,
    });
  events.push({ type: 'creatureDied', playerId: c.owner, creatureId: c.id, cause });
  removeCreature(state, c.id);
  // La lava no deja cadáver.
  if (!reviving && !shatters && cause !== 'lava') makeCorpse(state, c, c.x, c.y);
}

/** Las tareas de Imp que ya no tienen sentido (el cuerpo ya no está disponible o no hay a dónde llevarlo) las limpia `isTaskValid`. */
export function isBodyTaskValid(state: MatchState, rules: Rules, task: Task): boolean {
  if (task.kind === 'rescue') {
    const c = state.creatures.find((k) => k.id === task.bodyId);
    if (!c || c.downedUntil <= 0 || state.tick >= c.downedUntil || c.prisonerOf !== 0) return false;
    if (c.carriedBy !== 0 && c.carriedBy !== task.reservedBy) return false;
    // Ya en brazos hacia la Prisión, sigue valiendo aunque la última celda la ocupe otra.
    if (c.carriedBy !== 0 && c.owner !== task.owner && hasRoom(state, task.owner, 'prison'))
      return true;
    return hasRoom(state, task.owner, rescueRoomType(state, rules, c, task.owner));
  }
  const b = state.corpses.find((k) => k.id === task.bodyId);
  if (!b || b.buriedIn !== 0) return false;
  if (b.carriedBy !== 0 && b.carriedBy !== task.reservedBy) return false;
  return hasRoom(state, task.owner, 'graveyard');
}

/**
 * Cada tick: para cada jugador con Imps, crea la tarea de llevarse cada criatura derrotada (a su Guarida si es suya, a su
 * Cámara de tortura si es enemiga) y cada cadáver suelto (al Cementerio) que ve y para los que tiene a dónde llevarlos.
 */
export function scanBodyTasks(state: MatchState, rules: Rules): void {
  const bodies = state.creatures.filter(
    (c) =>
      c.downedUntil > 0 && state.tick < c.downedUntil && c.carriedBy === 0 && c.prisonerOf === 0,
  );
  const loose = state.corpses.filter((b) => b.carriedBy === 0 && b.buriedIn === 0);
  if (bodies.length === 0 && loose.length === 0) return;
  for (const p of state.players) {
    if (p.eliminated || !state.imps.some((i) => i.owner === p.id)) continue;
    const exists = (kind: Task['kind'], id: number) =>
      state.tasks.some((t) => t.owner === p.id && t.kind === kind && t.bodyId === id);
    const add = (kind: Task['kind'], id: number, x: number, y: number) => {
      state.tasks.push({
        id: state.nextTaskId++,
        owner: p.id,
        kind,
        tile: Math.floor(y) * state.width + Math.floor(x),
        reservedBy: 0,
        blockedVersion: -1,
        auto: false,
        bodyId: id,
      });
    };
    for (const c of bodies) {
      if (!hasRoom(state, p.id, rescueRoomType(state, rules, c, p.id)) || exists('rescue', c.id))
        continue;
      // Las propias siempre se conocen; las ajenas solo si se ven.
      const tile = Math.floor(c.y) * state.width + Math.floor(c.x);
      if (c.owner !== p.id && !isVisible(state, rules, p.id, tile)) continue;
      add('rescue', c.id, c.x, c.y);
    }
    if (!hasRoom(state, p.id, 'graveyard')) continue;
    for (const b of loose) {
      const tile = Math.floor(b.y) * state.width + Math.floor(b.x);
      if (exists('bury', b.id) || !isVisible(state, rules, p.id, tile)) continue;
      add('bury', b.id, b.x, b.y);
    }
  }
}

/** Los tiles a los que un Imp debe llevar lo que carga (vacío si ya no hay destino). */
export function carryDestination(state: MatchState, rules: Rules, imp: Imp): Set<number> {
  if (imp.carryKind === 'corpse') return new Set(roomTilesOf(state, imp.owner, 'graveyard'));
  const c = state.creatures.find((k) => k.id === imp.carryId);
  if (!c) return new Set();
  const tiles = roomTilesOf(state, imp.owner, rescueRoomType(state, rules, c, imp.owner));
  // Enemiga sin celda libre ni Cámara de tortura: a la Prisión de todos modos (cabe apretada).
  if (tiles.length === 0 && c.owner !== imp.owner)
    return new Set(roomTilesOf(state, imp.owner, 'prison'));
  return new Set(tiles);
}

/** El Imp llega al cuerpo: lo coge en brazos. Devuelve false si ya no se puede (otro se lo llevó, murió...). */
export function pickUpBody(state: MatchState, rules: Rules, imp: Imp, task: Task): boolean {
  if (!isBodyTaskValid(state, rules, task)) return false;
  if (task.kind === 'rescue') {
    const c = state.creatures.find((k) => k.id === task.bodyId) as Creature;
    c.carriedBy = imp.id;
    imp.carryKind = 'creature';
    imp.carryId = c.id;
  } else {
    const b = state.corpses.find((k) => k.id === task.bodyId) as Corpse;
    b.carriedBy = imp.id;
    imp.carryKind = 'corpse';
    imp.carryId = b.id;
  }
  return true;
}

/** El cuerpo en brazos sigue al Imp. */
export function syncCarried(state: MatchState, imp: Imp): void {
  if (imp.carryKind === 'creature') {
    const c = state.creatures.find((k) => k.id === imp.carryId);
    if (c) {
      c.x = imp.x;
      c.y = imp.y;
    }
  } else if (imp.carryKind === 'corpse') {
    const b = state.corpses.find((k) => k.id === imp.carryId);
    if (b) {
      b.x = imp.x;
      b.y = imp.y;
    }
  }
}

/**
 * El Imp llega a su destino con el cuerpo: lo deja. Una criatura propia se recupera en la Guarida; una enemiga pasa por la
 * Cámara de tortura (se convierte o muere dando oro); un cadáver se entierra en el Cementerio. Devuelve si se entregó.
 */
export function deliverBody(
  state: MatchState,
  rules: Rules,
  imp: Imp,
  events: SimEvent[],
): boolean {
  const owner = state.players.find((p) => p.id === imp.owner);
  if (!owner) return false;
  const tile = Math.floor(imp.y) * state.width + Math.floor(imp.x);
  const room = state.rooms.find((r) => r.id === state.roomAt[tile] && r.owner === imp.owner);
  if (imp.carryKind === 'corpse') {
    const corpse = state.corpses.find((k) => k.id === imp.carryId);
    const def = rules.roomDefs['graveyard'];
    if (!corpse || !room || room.type !== 'graveyard' || !def?.skeletonRiseSeconds) return false;
    corpse.carriedBy = 0;
    corpse.buriedIn = room.id;
    corpse.riseAt = state.tick + secondsToTicks(rules, def.skeletonRiseSeconds);
    corpse.x = imp.x;
    corpse.y = imp.y;
    imp.carryKind = 'none';
    imp.carryId = 0;
    events.push({
      type: 'corpseBuried',
      playerId: imp.owner,
      corpseId: corpse.id,
      x: imp.x,
      y: imp.y,
    });
    return true;
  }
  const c = state.creatures.find((k) => k.id === imp.carryId);
  if (!c || !room) return false;
  const downed = rules.data.global.downed;
  c.carriedBy = 0;
  imp.carryKind = 'none';
  imp.carryId = 0;
  c.x = imp.x;
  c.y = imp.y;
  const heal = () => {
    c.downedUntil = 0;
    c.hp = Math.max(1, Math.round(creatureMaxHp(rules, c) * downed.reviveHpFraction));
  };
  if (c.owner === imp.owner) {
    // Rescatada: se recupera en la Guarida, descansando en su cama si tiene.
    if (room.type !== 'lair') return false;
    heal();
    c.blocked = {};
    if (assignBed(state, rules, c)) {
      c.goal = 'bed';
      c.mode = 'acting';
      c.actTimer = 0;
    }
    events.push({ type: 'creatureRescued', playerId: c.owner, creatureId: c.id, x: c.x, y: c.y });
    return true;
  }
  // Enemiga en la Cámara de tortura o en la Prisión: queda prisionera hasta que se decida su suerte (tickPrisoners).
  if (room.type !== 'tortureChamber' && room.type !== 'prison') return false;
  const seconds = rules.roomDefs[room.type]?.prisonSeconds ?? 0;
  c.prisonerOf = imp.owner;
  c.downedUntil = state.tick + Math.max(1, secondsToTicks(rules, seconds));
  events.push({
    type: 'creatureImprisoned',
    playerId: imp.owner,
    victimOwner: c.owner,
    creatureId: c.id,
    x: c.x,
    y: c.y,
    seconds,
  });
  return true;
}

/**
 * Cada tick, antes de las muertes: las prisioneras que cumplieron su tiempo en la Cámara de tortura se convierten en
 * aliadas (con `convertChance`, si su captor tiene sitio) o mueren dando oro y dejando su cadáver; las de la Prisión
 * mueren de hambre y se levantan como Esqueleto del captor. Si el captor pierde la sala donde estaba, la prisionera
 * vuelve a estar derrotada y suelta (alguien puede llevársela o muere al acabar el tiempo).
 */
export function tickPrisoners(state: MatchState, rules: Rules, events: SimEvent[]): void {
  for (const c of state.creatures.slice()) {
    if (c.prisonerOf === 0) continue;
    const jail = jailOf(state, c);
    if (!jail) {
      c.prisonerOf = 0;
      c.downedUntil =
        state.tick + Math.max(1, secondsToTicks(rules, rules.data.global.downed.seconds));
      continue;
    }
    if (state.tick < c.downedUntil) continue;
    const captor = state.players.find((p) => p.id === c.prisonerOf);
    c.prisonerOf = 0;
    if (!captor || captor.eliminated) continue; // sin captor, sigue su suerte de derrotada (muere en processDeaths)
    if (jail === 'prison') starveInPrison(state, rules, c, captor.id, events);
    else resolvePrisoner(state, rules, c, captor.id, events);
  }
}

/** Muere de hambre en la Prisión: si deja cadáver y el captor tiene sitio, se levanta al momento como su Esqueleto. */
function starveInPrison(
  state: MatchState,
  rules: Rules,
  c: Creature,
  captorId: PlayerId,
  events: SimEvent[],
): void {
  const corpseId = state.nextCorpseId;
  const tile = Math.floor(c.y) * state.width + Math.floor(c.x);
  dieDowned(state, rules, c, events, 'starvation');
  const corpse = state.corpses.find((b) => b.id === corpseId);
  if (!corpse || !hasPopulationRoom(state, rules, captorId)) return; // sin sitio: queda el cadáver
  state.corpses = state.corpses.filter((b) => b.id !== corpseId);
  raiseSkeleton(state, rules, captorId, tile, events);
}

/** Se levanta un Esqueleto del jugador; cada `summonEveryRisen`, el Cementerio invoca además su criatura (Vampiro). */
function raiseSkeleton(
  state: MatchState,
  rules: Rules,
  owner: PlayerId,
  tile: number,
  events: SimEvent[],
): void {
  const player = state.players.find((p) => p.id === owner);
  if (!player) return;
  const skeleton = newCreature(state, rules, owner, 'skeleton', tile);
  state.creatures.push(skeleton);
  events.push({
    type: 'skeletonRose',
    playerId: owner,
    creatureId: skeleton.id,
    x: skeleton.x,
    y: skeleton.y,
  });
  player.skeletonsRaised++;
  const g = rules.roomDefs['graveyard'];
  if (!g?.summonEveryRisen || !g.summonCreature) return;
  if (player.skeletonsRaised % g.summonEveryRisen !== 0) return;
  // Le toca: sale aquí mismo si hay cama; si no, espera (`tickGraveSummons`) y se avisa.
  if (!summonOwed(state, rules, owner, tile, events))
    events.push({ type: 'summonWaiting', playerId: owner, creature: g.summonCreature });
}

/** Invocaciones del Cementerio que se le deben al jugador y aún no han salido. */
export function graveSummonsOwed(rules: Rules, player: MatchState['players'][number]): number {
  const every = rules.roomDefs['graveyard']?.summonEveryRisen;
  if (!every) return 0;
  return Math.max(0, Math.floor(player.skeletonsRaised / every) - (player.graveSummons ?? 0));
}

/**
 * Saca una invocación pendiente del Cementerio si hay sitio (Cementerio y cama libre), en `tile` o, sin él, en el
 * primer tile de su Cementerio. Devuelve si salió.
 */
function summonOwed(
  state: MatchState,
  rules: Rules,
  owner: PlayerId,
  tile: number | null,
  events: SimEvent[],
): boolean {
  const player = state.players.find((p) => p.id === owner);
  const g = rules.roomDefs['graveyard'];
  if (!player || player.eliminated || !g?.summonCreature) return false;
  if (graveSummonsOwed(rules, player) <= 0) return false;
  const grave = state.rooms.find((r) => r.owner === owner && r.type === 'graveyard');
  if (!grave || !hasPopulationRoom(state, rules, owner)) return false;
  const at = tile ?? (grave.tiles[0] as number);
  const summoned = newCreature(state, rules, owner, g.summonCreature, at);
  state.creatures.push(summoned);
  player.graveSummons = (player.graveSummons ?? 0) + 1;
  events.push({
    type: 'creatureSummoned',
    playerId: owner,
    creatureId: summoned.id,
    x: summoned.x,
    y: summoned.y,
  });
  return true;
}

/** Cada segundo: las invocaciones del Cementerio que esperaban cama salen en cuanto la hay. */
export function tickGraveSummons(state: MatchState, rules: Rules, events: SimEvent[]): void {
  if (state.tick % rules.data.global.tickRate !== 0) return;
  for (const p of state.players) {
    // Partidas guardadas antes de este contador: lo ya invocado se da por hecho.
    if (p.graveSummons === undefined) {
      const every = rules.roomDefs['graveyard']?.summonEveryRisen ?? 0;
      p.graveSummons = every ? Math.floor(p.skeletonsRaised / every) : 0;
    }
    summonOwed(state, rules, p.id, null, events);
  }
}

/** Decide la suerte de una prisionera: aliada o muerta. */
function resolvePrisoner(
  state: MatchState,
  rules: Rules,
  c: Creature,
  captorId: PlayerId,
  events: SimEvent[],
): void {
  const owner = state.players.find((p) => p.id === captorId);
  if (!owner) return;
  const def = rules.roomDefs['tortureChamber'];
  const victimOwner = c.owner;
  const canJoin = hasPopulationRoom(state, rules, captorId);
  if (def?.convertChance !== undefined && canJoin && nextFloat(state) < def.convertChance) {
    c.downedUntil = 0;
    c.hp = Math.max(
      1,
      Math.round(creatureMaxHp(rules, c) * rules.data.global.downed.reviveHpFraction),
    );
    c.owner = captorId;
    c.mood = rules.data.mood.start;
    c.hunger = 0;
    c.sleep = 0;
    c.wageSat = 0;
    c.payPending = false;
    c.purse = 0;
    c.beds = [];
    c.blocked = {};
    c.targetRoom = 0;
    c.poisonedSince = -1;
    // Su propia cama en la Guarida del nuevo dueño, para descansar.
    assignBed(state, rules, c);
    events.push({
      type: 'creatureConverted',
      playerId: captorId,
      victimOwner,
      creatureId: c.id,
      x: c.x,
      y: c.y,
    });
    return;
  }
  // No se convierte: muere y su nuevo captor cobra su sueldo × `deathGoldWages`.
  const gold = Math.round(creatureWage(rules, c) * (def?.deathGoldWages ?? 0));
  owner.gold += Math.min(gold, goldRoom(state, rules, owner));
  events.push({
    type: 'creatureTortured',
    playerId: captorId,
    victimOwner,
    creatureId: c.id,
    x: c.x,
    y: c.y,
    gold,
  });
  dieDowned(state, rules, c, events, 'tortured');
}

/** Cada tick: los cadáveres enterrados se levantan como Esqueleto y los sueltos acaban desapareciendo. */
export function tickCorpses(state: MatchState, rules: Rules, events: SimEvent[]): void {
  if (state.corpses.length === 0) return;
  const decay = secondsToTicks(rules, rules.data.global.downed.corpseDecaySeconds);
  const keep: Corpse[] = [];
  for (const b of state.corpses) {
    if (b.carriedBy !== 0 && !findImp(state, b.carriedBy)) b.carriedBy = 0;
    if (b.carriedBy !== 0) {
      keep.push(b);
      continue;
    }
    if (b.buriedIn !== 0) {
      const room = state.rooms.find((r) => r.id === b.buriedIn && r.type === 'graveyard');
      if (!room) {
        b.buriedIn = 0; // perdieron el Cementerio: vuelve a estar tirado
      } else if (state.tick >= b.riseAt) {
        const player = state.players.find((p) => p.id === room.owner);
        if (!player || player.eliminated) continue; // se pierde con su dueño
        if (hasPopulationRoom(state, rules, room.owner)) {
          const tile = Math.floor(b.y) * state.width + Math.floor(b.x);
          raiseSkeleton(state, rules, room.owner, tile, events);
          continue; // el cadáver desaparece: ya es Esqueleto
        }
        b.riseAt = state.tick + 10; // sin sitio en la mazmorra: espera
      }
      keep.push(b);
      continue;
    }
    if (state.tick - b.born >= decay) continue; // nadie lo enterró: desaparece
    keep.push(b);
  }
  state.corpses = keep;
}
