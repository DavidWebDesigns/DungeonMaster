/**
 * Bot de prueba (docs/PLAN.md 9.2): estrategia simple y reproducible que usa exactamente el mismo protocolo
 * de comandos que un jugador. No mira nada que su jugador no vea: solo el plano inicial del mapa (público),
 * el terreno que ya vio y las entidades dentro de su niebla de guerra.
 *
 *  1. Excavar hacia las vetas cercanas y minar.
 *  2. Tesorería extra si se llena; luego Guarida, Criadero, Sala de entrenamiento y Biblioteca (3×3), y después las
 *     que piden otras (Taller, Cámara de tortura, Cementerio, Casino, Templo) en cuanto se pueden.
 *  3. Con la base montada, hacer crecer las salas tile a tile hasta su nivel máximo (Guarida y entrenamiento primero).
 *  4. Mantener 6 a 8 Imps.
 *  5. Defender: trampas, puertas y algún muro en la frontera de su territorio que da al enemigo.
 *  6. Excavar hacia la mina central y hacia el enemigo.
 *  7. Con 8 o más criaturas de nivel 3 o más: Llamada a las armas sobre lo más débil que se vea y soltar
 *     criaturas cerca del Corazón enemigo. Si la pelea va mal, Retirada y espera a recuperarse.
 *  8. Curar criaturas por debajo del 40 % de vida si hay maná.
 */
import type { DataSet } from '../data';
import { previewCommand } from '../sim/applyCommand';
import { isInCombat } from '../sim/combat';
import { creatureMaxHp } from '../sim/creatureStats';
import { treasuryCapacity, createImpCost, impCount } from '../sim/economy';
import { freeLairTiles } from '../sim/lairs';
import { visibleMask } from '../sim/fog';
import { tileIndex, tileX, tileY } from '../sim/grid';
import { roomCostRange } from '../sim/rooms';
import { nextFloat } from '../sim/rng';
import { isVeinTerrain, rulesOf } from '../sim/rules';
import type { Command, MatchState, PlayerId, PlayerState } from '../sim/types';
import { planDig } from './knowledge';

export interface Bot {
  readonly playerId: PlayerId;
  /** Comandos que el bot manda en este tick (casi siempre ninguno: decide una vez por segundo). */
  act(state: MatchState, data: DataSet): Command[];
  /** Copia de lo que el bot recuerda entre ticks: con ella se guarda la partida y se retoma igual (`createBot`). */
  memory(): BotMemory;
}

/** Lo que el bot recuerda entre ticks (todo número: se guarda como JSON). */
export interface BotMemory {
  rng: number;
  lastRoomTry: number;
  enemy: number;
  /** Tras una Retirada, no vuelve a atacar hasta este tick (las partidas guardadas antes no lo tienen). */
  regroupUntil?: number;
}

export interface BotOptions {
  /** Cuántos Imps intenta mantener. */
  targetImps?: number;
  /** Criaturas de nivel 3 o más que juntan antes de atacar. */
  attackArmy?: number;
  /** Si pasa este tiempo (en ticks) con al menos 4 criaturas, ataca aunque no sean tantas. */
  attackAfterTicks?: number;
  /** Cada cuántos ticks decide (por defecto, una vez por segundo). Más alto = bot más lento. */
  thinkEveryTicks?: number;
  /** Fracción de decisiones que se salta (por defecto 0,05). Más alta = bot más torpe. */
  mistakeChance?: number;
  /** Al atacar, lanza Acelerar sobre su criatura más fuerte que pelea (por defecto no). */
  useHaste?: boolean;
}

const ROOM_ORDER = ['lair', 'hatchery', 'trainingRoom', 'library'] as const;
/** Salas que se añaden después, en este orden, cuando se cumplen sus requisitos y sobra oro. */
const LATER_ROOMS = [
  'workshop',
  'tortureChamber',
  'prison',
  'graveyard',
  'casino',
  'temple',
  'combatPit',
] as const;
/** Qué salas hace crecer hasta su nivel máximo, por orden de preferencia. */
const GROW_ORDER = [
  'lair',
  'trainingRoom',
  'library',
  'hatchery',
  'workshop',
  'temple',
  'casino',
  'graveyard',
  'prison',
  'combatPit',
] as const;
/** Oro que deja sin tocar al hacer crecer salas o poner defensas (lo básico va antes). */
const GROW_RESERVE = 1200;
/** Cuántas defensas (trampas, puertas y muros) pone como mucho. */
const MAX_DEFENSES = 10;
/** Se construye siempre al menos de 3×3 (la Guarida mínima es 2×2, pero 3×3 da 9 camas). */
/** Tamaños que prueba el bot al construir una sala, del más grande al más pequeño (el tile n de una sala cuesta +20 %). */
const ROOM_SIZES: ReadonlyArray<{ w: number; h: number }> = [
  { w: 3, h: 3 },
  { w: 3, h: 2 },
  { w: 2, h: 2 },
];
const RESERVE_GOLD = 300;

export function createBot(
  playerId: PlayerId,
  seed: number,
  options: BotOptions = {},
  memory?: BotMemory,
): Bot {
  const opts = {
    targetImps: 7,
    attackArmy: 8,
    attackAfterTicks: 15000,
    thinkEveryTicks: 0,
    mistakeChance: 0.05,
    useHaste: false,
    ...options,
  };
  const mem: BotMemory = memory ? { ...memory } : { rng: seed | 0, lastRoomTry: -1000, enemy: 0 };

  function ownPlayer(state: MatchState): PlayerState | undefined {
    return state.players.find((p) => p.id === playerId);
  }

  function heartCenter(state: MatchState, owner: PlayerId): { x: number; y: number } | null {
    const room = state.rooms.find((r) => r.owner === owner && r.type === 'heart');
    if (!room) return null;
    let sx = 0;
    let sy = 0;
    for (const t of room.tiles) {
      sx += tileX(state, t);
      sy += tileY(state, t);
    }
    return { x: Math.round(sx / room.tiles.length), y: Math.round(sy / room.tiles.length) };
  }

  /** Primer sitio libre de w×h en suelo propio, empezando por el más cercano al Corazón. */
  function findRoomSpot(
    state: MatchState,
    data: DataSet,
    room: string,
    size: { w: number; h: number },
    /** Oro que puede gastar: solo valen los sitios que cuestan menos. */
    budget: number,
  ): { x: number; y: number; w: number; h: number } | null {
    const rules = rulesOf(data);
    const def = rules.roomDefs[room];
    if (!def) return null;
    const w = Math.max(def.minSize.w, size.w);
    const h = Math.max(def.minSize.h, size.h);
    const heart = heartCenter(state, playerId);
    const candidates: Array<{ x: number; y: number; d: number }> = [];
    for (let y = 0; y + h <= state.height; y++) {
      for (let x = 0; x + w <= state.width; x++) {
        if (state.owner[tileIndex(state, x, y)] !== playerId) continue;
        const d = heart ? Math.abs(x + w / 2 - heart.x) + Math.abs(y + h / 2 - heart.y) : 0;
        candidates.push({ x, y, d });
      }
    }
    // A igual distancia al Corazón se elige al azar (con la semilla del bot): por orden de tile favorecería una orientación.
    const keyed = candidates.map((c) => ({ c, k: nextFloat(mem) }));
    keyed.sort((a, b) => a.c.d - b.c.d || a.k - b.k);
    candidates.splice(0, candidates.length, ...keyed.map((x) => x.c));
    for (const c of candidates) {
      const rect = { x: c.x, y: c.y, w, h };
      // El coste depende del sitio (ampliar una sala vecina cuesta distinto que abrir una nueva).
      const res = previewCommand(state, data, playerId, { type: 'buildRoom', room, rect });
      if (res.ok && (res.cost ?? 0) <= budget) return rect;
    }
    return null;
  }

  function roomCount(state: MatchState, type: string): number {
    return state.rooms.filter((r) => r.owner === playerId && r.type === type).length;
  }

  /** Semilla (distinta de 0) para desempatar rutas de excavación. */
  function tieSeed(): number {
    return (Math.floor(nextFloat(mem) * 0x7fffffff) | 1) >>> 0;
  }

  function freeBeds(state: MatchState, data: DataSet): number {
    return freeLairTiles(state, rulesOf(data), playerId).length;
  }

  function planRooms(state: MatchState, data: DataSet, p: PlayerState, out: Command[]): void {
    const rules = rulesOf(data);
    const cap = treasuryCapacity(state, rules, playerId);
    // Tesorería extra si se llena.
    const wantTreasury = cap > 0 && p.gold >= cap * 0.9 && state.tick - mem.lastRoomTry > 100;
    let next: string | undefined = wantTreasury
      ? 'treasury'
      : ROOM_ORDER.find((r) => roomCount(state, r) === 0);
    // Con la base montada y las camas llenas, otra Guarida para que quepan más criaturas (hasta 3).
    if (
      !next &&
      roomCount(state, 'lair') < 3 &&
      freeBeds(state, data) === 0 &&
      state.creatures.filter((c) => c.owner === playerId).length < 14
    ) {
      next = 'lair';
    }
    // Después, las salas que piden otras, en cuanto se pueden (la vista previa dice si cumple los requisitos).
    if (!next && ROOM_ORDER.every((r) => roomCount(state, r) > 0))
      next = LATER_ROOMS.find(
        (r) =>
          roomCount(state, r) === 0 &&
          (rules.roomDefs[r]?.requiresRooms ?? []).every((q) => roomCount(state, q) > 0),
      );
    if (!next) return;
    const def = rules.roomDefs[next];
    if (!def) return;
    // Si no alcanza ni para la sala más pequeña, no se busca sitio.
    const smallest = ROOM_SIZES[ROOM_SIZES.length - 1] as { w: number; h: number };
    const cheapest = roomCostRange(
      rules,
      next,
      0,
      Math.max(def.minSize.w, smallest.w) * Math.max(def.minSize.h, smallest.h),
    );
    if (p.gold < cheapest + RESERVE_GOLD) return;
    mem.lastRoomTry = state.tick;
    for (const size of ROOM_SIZES) {
      const spot = findRoomSpot(state, data, next, size, p.gold - RESERVE_GOLD);
      if (spot) {
        out.push({ type: 'buildRoom', room: next, rect: spot });
        return;
      }
    }
  }

  /**
   * Hace crecer una sala hacia su nivel máximo: construye un tile de su tipo pegado a ella (las salas iguales que se
   * tocan se unen). Una sala por decisión, la primera de GROW_ORDER que aún no llega al máximo y tiene hueco al lado.
   */
  function planGrowth(state: MatchState, data: DataSet, p: PlayerState, out: Command[]): void {
    if (!ROOM_ORDER.every((r) => roomCount(state, r) > 0)) return;
    if (p.gold < GROW_RESERVE + RESERVE_GOLD) return;
    if (state.tick - mem.lastRoomTry < 30) return;
    const rules = rulesOf(data);
    for (const type of GROW_ORDER) {
      const max = rules.roomDefs[type]?.maxTiles ?? 0;
      for (const room of state.rooms) {
        if (room.owner !== playerId || room.type !== type || room.tiles.length >= max) continue;
        const tried = new Set<number>();
        for (const t of room.tiles) {
          for (const n of [t - 1, t + 1, t - state.width, t + state.width]) {
            if (n < 0 || n >= state.terrain.length || tried.has(n)) continue;
            // Sin saltar de fila al mirar a izquierda y derecha.
            if (Math.abs(tileX(state, n) - tileX(state, t)) > 1) continue;
            tried.add(n);
            if (state.owner[n] !== playerId || state.roomAt[n] !== 0) continue;
            const rect = { x: tileX(state, n), y: tileY(state, n), w: 1, h: 1 };
            const res = previewCommand(state, data, playerId, {
              type: 'buildRoom',
              room: type,
              rect,
            });
            if (res.ok && (res.cost ?? 0) <= p.gold - GROW_RESERVE) {
              mem.lastRoomTry = state.tick;
              out.push({ type: 'buildRoom', room: type, rect });
              return;
            }
          }
        }
      }
    }
  }

  /**
   * Defensas: en la frontera de su territorio (suelo propio sin sala que toca algo que no es suyo), del lado del
   * enemigo, pone trampas y, de vez en cuando, una puerta o un muro de piedra. Pocas y de una en una.
   */
  function planDefense(state: MatchState, data: DataSet, p: PlayerState, out: Command[]): void {
    if (p.gold < GROW_RESERVE + RESERVE_GOLD) return;
    const mine = state.traps.filter((t) => t.owner === playerId).length;
    // Más defensas cuanto más avanza la partida (una cada 2 minutos), hasta el tope.
    const allowed = Math.min(MAX_DEFENSES, 1 + Math.floor(state.tick / 1200));
    if (mine >= allowed) return;
    const rules = rulesOf(data);
    const enemy = nearestEnemyBase(state, data);
    const gx = enemy ? enemy.x + enemy.w / 2 : state.width / 2;
    const gy = enemy ? enemy.y + enemy.h / 2 : state.height / 2;
    const trapped = new Set(state.traps.map((t) => t.tile));
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < state.terrain.length; i++) {
      if (state.owner[i] !== playerId || state.roomAt[i] !== 0 || trapped.has(i)) continue;
      if (!rules.walkable[state.terrain[i] as number]) continue;
      const x = tileX(state, i);
      const frontier = [i - 1, i + 1, i - state.width, i + state.width].some(
        (n) =>
          n >= 0 &&
          n < state.terrain.length &&
          Math.abs(tileX(state, n) - x) <= 1 &&
          rules.walkable[state.terrain[n] as number] &&
          state.owner[n] !== playerId,
      );
      if (!frontier) continue;
      const d = Math.abs(x - gx) + Math.abs(tileY(state, i) - gy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) return;
    const tile = { x: tileX(state, best), y: tileY(state, best) };
    // Cada tercera defensa, una puerta (deja pasar a las suyas); el resto, la mejor trampa que pueda pagar.
    const wantDoor = mine % 3 === 2;
    const options = rules.data.traps
      .filter((d) => (wantDoor ? d.family === 'door' && !d.sealed : d.family !== 'door'))
      .sort((a, b) => b.goldCost - a.goldCost);
    for (const d of options) {
      if (d.goldCost > p.gold - GROW_RESERVE) continue;
      const cmd: Command = { type: 'buildTrap', trap: d.id, tile };
      if (previewCommand(state, data, playerId, cmd).ok) {
        out.push(cmd);
        return;
      }
    }
  }

  /**
   * Si sus criaturas que pelean van perdiendo (la mitad o más por debajo del 35 % de vida), las retira al Corazón y
   * no vuelve a atacar hasta que se recuperen un poco.
   */
  function planRetreat(state: MatchState, data: DataSet, p: PlayerState, out: Command[]): boolean {
    const rules = rulesOf(data);
    const spell = rules.spells['retreat'];
    if (!spell || p.mana < spell.mana || state.tick < (p.cooldowns['retreat'] ?? 0)) return false;
    const fighting = state.creatures.filter(
      (c) => c.owner === playerId && !c.held && c.downedUntil === 0 && isInCombat(state, rules, c),
    );
    if (fighting.length < 3) return false;
    const weak = fighting.filter((c) => c.hp < creatureMaxHp(rules, c) * 0.35);
    if (weak.length * 2 < fighting.length) return false;
    // En el centro de las que pelean (el círculo de la Retirada las recoge).
    const cx = Math.floor(fighting.reduce((n, c) => n + c.x, 0) / fighting.length);
    const cy = Math.floor(fighting.reduce((n, c) => n + c.y, 0) / fighting.length);
    const cmd: Command = { type: 'castSpell', spell: 'retreat', target: { x: cx, y: cy } };
    if (!previewCommand(state, data, playerId, cmd).ok) return false;
    out.push(cmd);
    mem.regroupUntil = state.tick + 60 * data.global.tickRate;
    return true;
  }

  /** Un Imp que holgazanea mientras hay trabajo marcado se lleva una bofetada (lo despierta y trabaja más rápido). */
  function planSlap(state: MatchState, p: PlayerState, out: Command[]): void {
    if (state.tick < p.slapReadyTick) return;
    if (!state.tasks.some((t) => t.owner === playerId && t.reservedBy === 0)) return;
    const lazy = state.imps.find(
      (i) => i.owner === playerId && !i.held && i.loafUntil > state.tick,
    );
    if (lazy) out.push({ type: 'slap', id: lazy.id, kind: 'imp' });
  }

  function planImps(state: MatchState, data: DataSet, p: PlayerState, out: Command[]): void {
    const rules = rulesOf(data);
    if (impCount(state, playerId) >= opts.targetImps) return;
    if (state.tick < (p.cooldowns['createImp'] ?? 0)) return;
    if (p.mana < createImpCost(state, rules, playerId) + 100) return;
    // Un tile propio de la base cerca del Corazón.
    const heart = heartCenter(state, playerId);
    if (!heart) return;
    for (let r = 2; r < 8; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = heart.x + dx;
          const y = heart.y + dy;
          if (x < 0 || y < 0 || x >= state.width || y >= state.height) continue;
          const res = previewCommand(state, data, playerId, {
            type: 'castSpell',
            spell: 'createImp',
            target: { x, y },
          });
          if (res.ok) {
            out.push({ type: 'castSpell', spell: 'createImp', target: { x, y } });
            return;
          }
        }
      }
    }
  }

  function planDigging(state: MatchState, data: DataSet, p: PlayerState, out: Command[]): void {
    const rules = rulesOf(data);
    const pending = state.tasks.filter((t) => t.owner === playerId && t.kind === 'dig').length;
    if (pending >= 3) return;
    const cap = treasuryCapacity(state, rules, playerId);
    const vein = (tile: number) => isVeinTerrain(rules.terrain[state.terrain[tile] as number]);
    let path = null;
    // 0. Con el ejército listo para atacar, primero abrir camino hasta el rival (si no, nunca llega a rematarlo).
    if (armyReady(state)) {
      const enemy = nearestEnemyBase(state, data);
      if (enemy) {
        const r = enemy;
        path = planDig(
          state,
          data,
          playerId,
          (t) => {
            const x = tileX(state, t);
            const y = tileY(state, t);
            return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
          },
          tieSeed(),
        );
      }
    }
    // 1. Oro mientras haya sitio en la Tesorería.
    if (!path?.tiles.length && cap > 0 && p.gold < cap * 0.85)
      path = planDig(state, data, playerId, vein, tieSeed());
    // 2. Mina central, y 3. el enemigo, cuando la base está montada.
    const baseDone = ROOM_ORDER.every((r) => roomCount(state, r) > 0);
    if (!path && (baseDone || state.tick > 6000)) {
      const cx = Math.floor(state.width / 2);
      const cy = Math.floor(state.height / 2);
      path = planDig(
        state,
        data,
        playerId,
        (t) => Math.abs(tileX(state, t) - cx) <= 2 && Math.abs(tileY(state, t) - cy) <= 2,
      );
    }
    if (!path || path.tiles.length === 0) {
      const enemy = nearestEnemyBase(state, data);
      if (enemy) {
        const r = enemy;
        path = planDig(
          state,
          data,
          playerId,
          (t) => {
            const x = tileX(state, t);
            const y = tileY(state, t);
            return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
          },
          tieSeed(),
        );
      }
    }
    if (path && path.tiles.length > 0) {
      const tiles = path.tiles
        .slice(0, 24)
        .map((t) => ({ x: tileX(state, t), y: tileY(state, t) }));
      out.push({ type: 'dig', tiles });
    }
  }

  /**
   * Zona inicial del enemigo al que ataca. Elige el más cercano a la base propia (el plano del mapa es público);
   * si hay varios a igual distancia, al azar con la semilla del bot y se queda con esa elección mientras siga vivo.
   * (Elegir siempre por id haría que el jugador 1 recibiera más ataques que los demás.)
   */
  function nearestEnemyBase(
    state: MatchState,
    data: DataSet,
  ): { x: number; y: number; w: number; h: number } | null {
    const me = ownPlayer(state);
    const mine = data.map.bases.find((b) => b.slot === me?.slot);
    if (!mine) return null;
    const kept = state.players.find((q) => q.id === mem.enemy && !q.eliminated);
    if (kept) return data.map.bases.find((k) => k.slot === kept.slot)?.claimed ?? null;
    let bestD = Infinity;
    let tied: PlayerState[] = [];
    for (const q of state.players) {
      if (q.id === playerId || q.eliminated) continue;
      const b = data.map.bases.find((k) => k.slot === q.slot);
      if (!b) continue;
      const d = Math.abs(b.heart.x - mine.heart.x) + Math.abs(b.heart.y - mine.heart.y);
      if (d < bestD) {
        bestD = d;
        tied = [q];
      } else if (d === bestD) tied.push(q);
    }
    if (tied.length === 0) return null;
    const pick = tied[Math.floor(nextFloat(mem) * tied.length)] as PlayerState;
    mem.enemy = pick.id;
    return data.map.bases.find((k) => k.slot === pick.slot)?.claimed ?? null;
  }

  function planHeal(state: MatchState, data: DataSet, p: PlayerState, out: Command[]): void {
    const rules = rulesOf(data);
    if (state.tick < (p.cooldowns['heal'] ?? 0) || p.mana < (rules.spells['heal']?.mana ?? 0) + 200)
      return;
    const hurt = state.creatures
      .filter(
        (c) =>
          c.owner === playerId &&
          !c.held &&
          c.downedUntil === 0 && // una derrotada no se cura: la salvan los Imps
          c.hp < creatureMaxHp(rules, c) * 0.4 &&
          c.healTicksLeft === 0,
      )
      .sort(
        (a, b) => a.hp / creatureMaxHp(rules, a) - b.hp / creatureMaxHp(rules, b) || a.id - b.id,
      );
    if (hurt[0]) out.push({ type: 'castSpell', spell: 'heal', creature: hurt[0].id });
  }

  /** Lo más débil que el jugador ve del enemigo: criaturas heridas primero, luego el Corazón, luego salas. */
  function weakestVisibleEnemy(
    state: MatchState,
    data: DataSet,
  ): { x: number; y: number; heart: boolean } | null {
    const rules = rulesOf(data);
    const vis = visibleMask(state, rules, playerId);
    const seenCreatures = state.creatures
      .filter(
        (c) =>
          c.owner !== playerId &&
          !c.held &&
          vis[tileIndex(state, Math.floor(c.x), Math.floor(c.y))] === 1,
      )
      .sort((a, b) => a.hp - b.hp || a.id - b.id);
    for (const room of state.rooms) {
      if (room.owner === playerId || room.type !== 'heart') continue;
      const t = room.tiles[Math.floor(room.tiles.length / 2)] as number;
      if (vis[t] === 1) return { x: tileX(state, t), y: tileY(state, t), heart: true };
    }
    if (seenCreatures[0])
      return { x: Math.floor(seenCreatures[0].x), y: Math.floor(seenCreatures[0].y), heart: false };
    for (const room of state.rooms) {
      if (room.owner === playerId || room.type === 'portal') continue;
      const t = room.tiles.find((k) => vis[k] === 1);
      if (t !== undefined) return { x: tileX(state, t), y: tileY(state, t), heart: false };
    }
    return null;
  }

  /** Tile visible y caminable más cercano al Corazón del enemigo más próximo (su posición inicial es pública). */
  function advanceTarget(
    state: MatchState,
    data: DataSet,
    vis: Uint8Array,
  ): { x: number; y: number; heart: boolean } | null {
    const base = nearestEnemyBase(state, data);
    if (!base) return null;
    const rules = rulesOf(data);
    const gx = base.x + base.w / 2;
    const gy = base.y + base.h / 2;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < vis.length; i++) {
      if (vis[i] !== 1 || !rules.walkable[state.terrain[i] as number]) continue;
      const d = Math.abs(tileX(state, i) - gx) + Math.abs(tileY(state, i) - gy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best < 0 ? null : { x: tileX(state, best), y: tileY(state, best), heart: false };
  }

  /** ¿Tiene ejército para atacar? (bastantes de nivel 3 o más, o al menos 4 pasado un tiempo). */
  function armyReady(state: MatchState): boolean {
    const army = state.creatures.filter((c) => c.owner === playerId);
    const strong = army.filter((c) => c.level >= 3).length;
    return strong >= opts.attackArmy || (state.tick >= opts.attackAfterTicks && army.length >= 4);
  }

  function planAttack(state: MatchState, data: DataSet, p: PlayerState, out: Command[]): void {
    const rules = rulesOf(data);
    const army = state.creatures.filter((c) => c.owner === playerId);
    if (!armyReady(state) || state.tick < (mem.regroupUntil ?? 0)) return;
    // Acelerar a su criatura más fuerte que pelea (solo en las dificultades que lo usan).
    if (opts.useHaste) {
      const haste = rules.spells['haste'];
      if (haste && p.mana >= haste.mana + 300 && state.tick >= (p.cooldowns['haste'] ?? 0)) {
        const c = army
          .filter(
            (k) =>
              !k.held &&
              k.downedUntil === 0 &&
              isInCombat(state, rules, k) &&
              k.hasteUntil <= state.tick,
          )
          .sort((a, b) => b.level - a.level || a.id - b.id)[0];
        if (c) out.push({ type: 'castSpell', spell: 'haste', creature: c.id });
      }
    }
    const vis = visibleMask(state, rules, playerId);
    // Sin enemigos a la vista, avanza: marca el tile visible más cercano a la base enemiga, y al llegar
    // las criaturas ven más lejos y encuentran por dónde seguir.
    const target = weakestVisibleEnemy(state, data) ?? advanceTarget(state, data, vis);
    if (!target) return;

    // Las criaturas que lleva en la mano se sueltan en el tile PROPIO y caminable más cercano al objetivo
    // (solo se puede soltar en terreno conquistado); desde ahí asaltan al enemigo visible más cercano.
    if (p.hand.length > 0) {
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < vis.length; i++) {
        if (state.owner[i] !== playerId || !rules.walkable[state.terrain[i] as number]) continue;
        const d = Math.abs(tileX(state, i) - target.x) + Math.abs(tileY(state, i) - target.y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      if (best >= 0)
        for (let k = 0; k < p.hand.length; k++)
          out.push({ type: 'drop', tile: { x: tileX(state, best), y: tileY(state, best) } });
      return;
    }
    // Llamada a las armas sobre el objetivo.
    const call = rules.spells['callToArms'];
    if (
      call &&
      p.rallyTile < 0 &&
      state.tick >= (p.cooldowns['callToArms'] ?? 0) &&
      p.mana >= call.mana
    ) {
      const res = previewCommand(state, data, playerId, {
        type: 'castSpell',
        spell: 'callToArms',
        target: { x: target.x, y: target.y },
      });
      if (res.ok) {
        out.push({ type: 'castSpell', spell: 'callToArms', target: { x: target.x, y: target.y } });
        return;
      }
    }
    // Y a mano: recoge a las criaturas más fuertes que no estén peleando y las lleva a la zona visible del enemigo.
    const free = army
      .filter(
        (c) =>
          !c.held &&
          // Las que combaten (o acaban de ser atacadas) no se pueden retirar del mapa.
          !isInCombat(state, rules, c) &&
          c.downedUntil === 0 &&
          c.goal !== 'flee' &&
          // Sobre suelo de otro jugador no se puede coger.
          [0, c.owner].includes(
            state.owner[Math.floor(c.y) * state.width + Math.floor(c.x)] ?? 0,
          ) &&
          c.hp > creatureMaxHp(rules, c) * 0.6,
      )
      .sort((a, b) => b.level - a.level || a.id - b.id)
      .slice(0, rules.data.global.hand.capacity);
    for (const c of free) out.push({ type: 'pickUp', id: c.id });
  }

  return {
    playerId,
    memory: () => ({ ...mem }),
    act(state, data) {
      const p = ownPlayer(state);
      if (!p || p.eliminated || state.status === 'ended') return [];
      // Una decisión por segundo, repartida entre bots para no hacerlo todos en el mismo tick.
      const every = opts.thinkEveryTicks > 0 ? opts.thinkEveryTicks : data.global.tickRate;
      if ((state.tick + playerId * 3) % every !== 0) return [];
      // Un poco de aleatoriedad (con la semilla del bot) para que las partidas no sean idénticas.
      if (nextFloat(mem) < opts.mistakeChance) return [];
      const out: Command[] = [];
      planHeal(state, data, p, out);
      if (!planRetreat(state, data, p, out)) planAttack(state, data, p, out);
      planImps(state, data, p, out);
      planSlap(state, p, out);
      planRooms(state, data, p, out);
      planGrowth(state, data, p, out);
      planDefense(state, data, p, out);
      planDigging(state, data, p, out);
      return out.slice(0, 12);
    },
  };
}
