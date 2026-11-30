/**
 * Sucesos del terreno:
 * - Pozos de agua y lava: 1 tile cada uno, repartidos al azar (con la semilla) en 8 partes del mapa. Parecen tierra
 *   (`apparentTerrain`) hasta que se excava alguno de los 8 tiles de alrededor.
 * - Inundación: al excavar un tile pegado (por un lado) a agua o lava, a los pocos segundos ese tile se inunda. La lava
 *   mata a quien esté en él; el agua lo cierra y deja aturdido 1 minuto a quien estuviera dentro (lo saca a la orilla).
 * - Oro que reaparece: cuando ya no queda ninguna veta de oro en el mapa, cada `goldRespawn.intervalSeconds` una tierra
 *   al azar se convierte en veta.
 */
import type { MapFile } from '../schemas';
import { applyStatus, canStandOn } from './abilities';
import { stopCreature } from './behavior';
import { dieDowned } from './bodies';
import { tileIndex } from './grid';
import { resetImp } from './imps';
import { nextInt, shuffled, type RngHolder } from './rng';
import type { Rules } from './rules';
import { removeTask } from './tasks';
import type { MatchState, SimEvent } from './types';

const OFFSETS8: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];
const OFFSETS4: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
];

function around(
  state: MatchState,
  tile: number,
  offsets: ReadonlyArray<readonly [number, number]>,
): number[] {
  const x = tile % state.width;
  const y = Math.floor(tile / state.width);
  const out: number[] = [];
  for (const [dx, dy] of offsets) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < state.width && ny < state.height)
      out.push(tileIndex(state, nx, ny));
  }
  return out;
}

/** ¿Es un pozo que todavía no se ha descubierto? */
export const isHiddenPool = (state: MatchState, tile: number): boolean =>
  state.hiddenPools.includes(tile);

/** Terreno que ven los jugadores: un pozo oculto parece tierra. */
export function apparentTerrain(state: MatchState, rules: Rules, tile: number): number {
  const t = state.terrain[tile] as number;
  if (state.hiddenPools.length === 0 || !isHiddenPool(state, tile)) return t;
  return rules.terrainIndex['earth'] ?? t;
}

/**
 * Parte del mapa (0 a 7) de un tile: los cuatro cuadrantes alrededor del centro, cada uno partido en dos por su
 * diagonal. Solo con enteros (sin ángulos) para que dé lo mismo en cualquier máquina.
 */
export function mapSector(width: number, height: number, x: number, y: number): number {
  const dx = 2 * x + 1 - width;
  const dy = 2 * y + 1 - height;
  const q = dx >= 0 ? (dy >= 0 ? 0 : 3) : dy >= 0 ? 1 : 2;
  return q * 2 + (Math.abs(dx) >= Math.abs(dy) ? 0 : 1);
}

/**
 * Coloca los pozos al crear la partida: uno por parte del mapa (8), cada uno en una tierra rodeada de tierra, lejos de
 * las bases y separado de los demás. Usa un generador propio sacado de la semilla para no cambiar el resto del azar.
 */
export function placePools(state: MatchState, rules: Rules, map: MapFile): void {
  const cfg = rules.data.global.pools;
  const earth = rules.terrainIndex['earth'];
  const liquids = [
    ...Array<string>(cfg.water).fill('water'),
    ...Array<string>(cfg.lava).fill('lava'),
  ];
  if (earth === undefined || liquids.length === 0) return;
  const rng: RngHolder = { rng: (state.seed ^ 0x2c1b3c6d) | 0 };
  const kinds = shuffled(rng, liquids);
  const farFromBases = (x: number, y: number) =>
    map.bases.every((b) => {
      const r = b.claimed;
      const ddx = x < r.x ? r.x - x : x >= r.x + r.w ? x - (r.x + r.w - 1) : 0;
      const ddy = y < r.y ? r.y - y : y >= r.y + r.h ? y - (r.y + r.h - 1) : 0;
      return Math.max(ddx, ddy) >= cfg.minDistanceFromBase;
    });
  const bySector: number[][] = Array.from({ length: 8 }, () => []);
  for (let y = 1; y < state.height - 1; y++)
    for (let x = 1; x < state.width - 1; x++) {
      const i = tileIndex(state, x, y);
      if (state.terrain[i] !== earth || !farFromBases(x, y)) continue;
      if (!around(state, i, OFFSETS8).every((n) => state.terrain[n] === earth)) continue;
      bySector[mapSector(state.width, state.height, x, y)]!.push(i);
    }
  const chosen: number[] = [];
  const spaced = (t: number) =>
    chosen.every((c) => {
      const ddx = (c % state.width) - (t % state.width);
      const ddy = Math.floor(c / state.width) - Math.floor(t / state.width);
      return ddx * ddx + ddy * ddy >= cfg.minSpacing * cfg.minSpacing;
    });
  kinds.forEach((kind, k) => {
    const candidates = shuffled(rng, bySector[k % 8]!).filter((t) => !chosen.includes(t));
    const tile = candidates.find(spaced) ?? candidates[0];
    if (tile === undefined) return;
    chosen.push(tile);
    state.terrain[tile] = rules.terrainIndex[kind] as number;
    state.goldLeft[tile] = 0;
    state.hiddenPools.push(tile);
  });
  state.hiddenPools.sort((a, b) => a - b);
}

/** Se descubre el pozo que tenga excavado (o caminable) alguno de los 8 tiles de alrededor. */
function revealPools(state: MatchState, rules: Rules, events: SimEvent[]): void {
  if (state.hiddenPools.length === 0) return;
  const earth = rules.terrainIndex['earth'];
  const revealed = state.hiddenPools.filter((p) =>
    around(state, p, OFFSETS8).some(
      (n) => state.terrain[n] !== earth && !state.hiddenPools.includes(n),
    ),
  );
  if (revealed.length === 0) return;
  state.hiddenPools = state.hiddenPools.filter((p) => !revealed.includes(p));
  for (const tile of revealed) {
    // Las marcas de excavar que hubiera sobre él (parecía tierra) ya no valen.
    for (const t of state.tasks.filter((k) => k.tile === tile && k.kind === 'dig'))
      removeTask(state, t.id);
    events.push({ type: 'tileChanged', tile });
    events.push({ type: 'poolRevealed', tile, liquid: liquidAt(state, rules, tile) ?? 'water' });
  }
  state.mapVersion++;
}

/** 'water' o 'lava' si el tile es de agua o lava; undefined si no. */
export function liquidAt(
  state: MatchState,
  rules: Rules,
  tile: number,
): 'water' | 'lava' | undefined {
  const t = state.terrain[tile];
  if (t === rules.terrainIndex['lava']) return 'lava';
  if (t === rules.terrainIndex['water']) return 'water';
  return undefined;
}

/**
 * Se acaba de excavar `tile`: si toca por un lado agua o lava, se inundará a los `floodDelaySeconds` (la lava gana si
 * toca las dos).
 */
export function scheduleFlood(state: MatchState, rules: Rules, tile: number): void {
  const near = around(state, tile, OFFSETS4).map((n) => liquidAt(state, rules, n));
  const liquid = near.includes('lava') ? 'lava' : near.includes('water') ? 'water' : undefined;
  if (!liquid || state.floods.some((f) => f.tile === tile)) return;
  const delay = Math.round(rules.data.global.pools.floodDelaySeconds * rules.data.global.tickRate);
  state.floods.push({ tile, liquid, at: state.tick + delay });
}

/** Tile caminable más cercano (anillos de 8 vecinos, hasta 3 tiles) para sacar a alguien del agua; -1 si no hay. */
function shoreTile(state: MatchState, rules: Rules, tile: number): number {
  const x = tile % state.width;
  const y = Math.floor(tile / state.width);
  for (let r = 1; r <= 3; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
        const n = tileIndex(state, nx, ny);
        if (rules.walkable[state.terrain[n] as number] && state.doorAt[n] === 0) return n;
      }
  return -1;
}

function flood(
  state: MatchState,
  rules: Rules,
  tile: number,
  liquid: 'water' | 'lava',
  events: SimEvent[],
): void {
  // Solo se inunda el suelo que sigue abierto y sin sala ni puerta (si ya se construyó encima, se libra).
  if (!rules.walkable[state.terrain[tile] as number] || state.roomAt[tile] !== 0) return;
  if (state.doorAt[tile] !== 0) return;
  state.terrain[tile] = rules.terrainIndex[liquid] as number;
  state.owner[tile] = 0;
  state.goldLeft[tile] = 0;
  state.traps = state.traps.filter((t) => t.tile !== tile);
  for (const t of state.tasks.filter(
    (k) => k.tile === tile && k.kind !== 'rescue' && k.kind !== 'bury',
  ))
    removeTask(state, t.id);
  const g = rules.data.global;
  const onTile = (u: { x: number; y: number }) =>
    tileIndex(state, Math.floor(u.x), Math.floor(u.y)) === tile;
  const shore = shoreTile(state, rules, tile);
  const toShore = (u: { x: number; y: number }) => {
    if (shore < 0) return;
    u.x = (shore % state.width) + 0.5;
    u.y = Math.floor(shore / state.width) + 0.5;
  };
  for (const c of state.creatures.slice()) {
    if (c.held || !onTile(c)) continue;
    // Quien puede estar sobre ese líquido (Salamandra en lava, Ángel caído) no sufre nada.
    if (canStandOn(state, rules, c, tile)) continue;
    if (liquid === 'lava') {
      events.push({ type: 'creatureBurned', playerId: c.owner, creatureId: c.id, tile });
      dieDowned(state, rules, c, events, 'lava');
    } else {
      toShore(c);
      stopCreature(c);
      applyStatus(state, rules, c, 'stun', 0, g.pools.waterStunSeconds);
    }
  }
  for (const imp of state.imps) {
    if (imp.held || !onTile(imp)) continue;
    if (liquid === 'lava') imp.hp = 0;
    else {
      toShore(imp);
      resetImp(state, imp);
      imp.stunUntil = state.tick + Math.round(g.pools.waterStunSeconds * g.tickRate);
    }
  }
  // Los cadáveres que hubiera ahí se pierden.
  state.corpses = state.corpses.filter((k) => !onTile(k));
  state.mapVersion++;
  events.push({ type: 'tileChanged', tile });
  events.push({ type: 'tileFlooded', tile, liquid });
}

function tickFloods(state: MatchState, rules: Rules, events: SimEvent[]): void {
  if (state.floods.length === 0) return;
  const due = state.floods.filter((f) => f.at <= state.tick);
  if (due.length === 0) return;
  state.floods = state.floods.filter((f) => f.at > state.tick);
  for (const f of due) flood(state, rules, f.tile, f.liquid, events);
}

/** Cuando no queda oro en el mapa, cada `goldRespawn.intervalSeconds` aparece una veta en una tierra al azar. */
function tickGoldRespawn(state: MatchState, rules: Rules, events: SimEvent[]): void {
  const g = rules.data.global;
  const gold = rules.terrainIndex['goldVein'];
  const earth = rules.terrainIndex['earth'];
  if (gold === undefined || earth === undefined) return;
  const interval = Math.round(g.goldRespawn.intervalSeconds * g.tickRate);
  if (state.goldRespawnAt === 0) {
    // Se comprueba una vez por segundo si ya se minó todo.
    if (state.tick % g.tickRate !== 0 || state.terrain.includes(gold)) return;
    state.goldRespawnAt = state.tick + interval;
    return;
  }
  if (state.tick < state.goldRespawnAt) return;
  state.goldRespawnAt = state.tick + interval;
  const options: number[] = [];
  for (let i = 0; i < state.terrain.length; i++)
    if (state.terrain[i] === earth && !isHiddenPool(state, i)) options.push(i);
  if (options.length === 0) return;
  const tile = options[nextInt(state, options.length)] as number;
  state.terrain[tile] = gold;
  state.goldLeft[tile] = rules.terrain[gold]?.goldPerTile ?? 0;
  state.mapVersion++;
  events.push({ type: 'tileChanged', tile });
  events.push({ type: 'goldAppeared', tile });
}

/** Paso del tick: descubrir pozos, inundar y hacer aparecer oro. */
export function tickTerrainEvents(state: MatchState, rules: Rules, events: SimEvent[]): void {
  revealPools(state, rules, events);
  tickFloods(state, rules, events);
  tickGoldRespawn(state, rules, events);
}
