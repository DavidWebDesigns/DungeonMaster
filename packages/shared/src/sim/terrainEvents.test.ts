import { describe, expect, it } from 'vitest';
import { loadMapVariant } from '../node';
import { applyCommand } from './applyCommand';
import { createMatch } from './createMatch';
import { rulesOf } from './rules';
import { completeTask, setTask } from './tasks';
import { apparentTerrain, mapSector } from './terrainEvents';
import { duel, loadData, run, spawn } from './testUtils';
import type { MatchState, SimEvent } from './types';
import type { DataSet } from '../data';

/** Datos reales con el mapa pedido (por defecto, el mediano). */
function loadDataSet(mapId?: string): DataSet {
  const base = loadData();
  if (!mapId) return base;
  const r = loadMapVariant(base, mapId);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.data;
}

const T = (data: DataSet, id: string) => data.terrain.findIndex((t) => t.id === id);

describe('pozos de agua y lava', () => {
  for (const mapId of ['map-4p-small', 'map-4p-01', 'map-4p-large']) {
    it(`${mapId}: 4 de agua y 4 de lava, de 1 tile, ocultos, uno en cada parte del mapa y separados`, () => {
      const data = loadDataSet(mapId);
      const cfg = data.global.pools;
      for (const seed of [1, 2, 3]) {
        const state = createMatch({ playerCount: 4 }, data, seed);
        const pools = state.hiddenPools;
        expect(pools).toHaveLength(8);
        const kinds = pools.map((p) => data.terrain[state.terrain[p]!]!.id).sort();
        expect(kinds).toEqual(['lava', 'lava', 'lava', 'lava', 'water', 'water', 'water', 'water']);
        const sectors = new Set(
          pools.map((p) =>
            mapSector(state.width, state.height, p % state.width, Math.floor(p / state.width)),
          ),
        );
        expect(sectors.size).toBe(8);
        const earth = T(data, 'earth');
        for (const p of pools) {
          // Rodeado de tierra (1 tile) y se ve como tierra.
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++)
              if (dx || dy) expect(state.terrain[p + dy * state.width + dx]).toBe(earth);
          expect(apparentTerrain(state, rulesOf(data), p)).toBe(earth);
          for (const q of pools) {
            if (q === p) continue;
            const ddx = (q % state.width) - (p % state.width);
            const ddy = Math.floor(q / state.width) - Math.floor(p / state.width);
            expect(Math.hypot(ddx, ddy)).toBeGreaterThanOrEqual(cfg.minSpacing - 4);
          }
        }
      }
    });
  }

  it('la misma semilla da los mismos pozos y otra semilla, otros', () => {
    const data = loadDataSet();
    const a = createMatch({ playerCount: 2 }, data, 7).hiddenPools;
    expect(createMatch({ playerCount: 2 }, data, 7).hiddenPools).toEqual(a);
    expect(createMatch({ playerCount: 2 }, data, 8).hiddenPools).not.toEqual(a);
  });

  it('el mapa ya no trae agua ni lava propios', () => {
    const data = loadDataSet();
    expect(data.map.rows.join('')).not.toMatch(/[wl]/);
  });
});

/** Un pozo del líquido pedido en (20, 20), oculto, con tierra alrededor y un pasillo abierto que llega a (20, 22). */
function poolWorld(liquid: 'water' | 'lava') {
  const { state, data } = duel();
  const rules = rulesOf(data);
  const earth = T(data, 'earth');
  const floor = T(data, 'neutralFloor');
  const at = (x: number, y: number) => y * state.width + x;
  for (let y = 17; y <= 25; y++) for (let x = 17; x <= 23; x++) state.terrain[at(x, y)] = earth;
  for (let y = 22; y <= 25; y++) state.terrain[at(20, y)] = floor;
  state.terrain[at(19, 23)] = floor;
  const pool = at(20, 20);
  state.terrain[pool] = T(data, liquid);
  state.hiddenPools = [pool];
  return { state, data, rules, at, pool, floor, earth };
}

/** Excava `tile` como lo haría un Imp. */
function dig(state: MatchState, data: DataSet, tile: number, events: SimEvent[] = []): SimEvent[] {
  const task = setTask(state, 1, 'dig', tile);
  completeTask(state, rulesOf(data), task, events);
  return events;
}

describe('descubrir un pozo e inundaciones', () => {
  it('excavar en diagonal lo descubre sin inundar; marcarlo antes vale y la marca se borra al descubrirlo', () => {
    const { state, data, at, pool } = poolWorld('lava');
    // Parece tierra: se puede marcar aunque nadie llegue todavía.
    const t = setTask(state, 1, 'dig', pool);
    expect(t).toBeTruthy();
    run(state, data, 1);
    expect(state.tasks.some((k) => k.tile === pool)).toBe(true);
    dig(state, data, at(21, 21));
    const events = run(state, data, 1);
    expect(state.hiddenPools).toEqual([]);
    expect(events.some((e) => e.type === 'poolRevealed')).toBe(true);
    expect(state.tasks.some((k) => k.tile === pool)).toBe(false);
    run(state, data, 60);
    expect(state.terrain[at(21, 21)]).toBe(T(data, 'neutralFloor'));
  });

  it('excavar al lado de la lava la desborda a los 3 s y mata a quien esté ahí (sin cadáver)', () => {
    const { state, data, at, pool } = poolWorld('lava');
    const n = at(20, 21);
    dig(state, data, n);
    const goblin = spawn(state, data, 1, 'goblin', 20.5, 21.5);
    goblin.goal = 'none';
    const imp = state.imps.find((i) => i.owner === 1)!;
    imp.x = 20.5;
    imp.y = 21.4;
    const events = run(state, data, 1);
    expect(state.hiddenPools).not.toContain(pool);
    expect(state.terrain[n]).toBe(T(data, 'neutralFloor'));
    // Mantiene a los dos en el tile hasta que llega la lava.
    for (let k = 0; k < 40; k++) {
      goblin.x = 20.5;
      goblin.y = 21.5;
      imp.x = 20.5;
      imp.y = 21.4;
      events.push(...run(state, data, 1));
      if (state.terrain[n] === T(data, 'lava')) break;
    }
    expect(state.terrain[n]).toBe(T(data, 'lava'));
    run(state, data, 1);
    expect(state.creatures.some((c) => c.id === goblin.id)).toBe(false);
    expect(state.imps.some((i) => i.id === imp.id)).toBe(false);
    expect(state.corpses).toHaveLength(0);
    expect(events.some((e) => e.type === 'creatureBurned')).toBe(true);
    expect(events.some((e) => e.type === 'tileFlooded')).toBe(true);
  });

  it('el agua cierra el tile y deja aturdida 1 minuto a la criatura, que sale a la orilla', () => {
    const { state, data, at } = poolWorld('water');
    const n = at(20, 21);
    dig(state, data, n);
    const goblin = spawn(state, data, 1, 'goblin', 20.5, 21.5);
    const imp = state.imps.find((i) => i.owner === 1)!;
    for (let k = 0; k < 40 && state.terrain[n] !== T(data, 'water'); k++) {
      goblin.x = 20.5;
      goblin.y = 21.5;
      imp.x = 20.5;
      imp.y = 21.4;
      run(state, data, 1);
    }
    expect(state.terrain[n]).toBe(T(data, 'water'));
    expect(state.creatures.some((c) => c.id === goblin.id)).toBe(true);
    expect(Math.floor(goblin.y) * state.width + Math.floor(goblin.x)).not.toBe(n);
    expect(
      rulesOf(data).walkable[
        state.terrain[Math.floor(goblin.y) * state.width + Math.floor(goblin.x)]!
      ],
    ).toBe(true);
    const stun = goblin.statuses.find((s) => s.kind === 'stun')!;
    expect((stun.until - state.tick) / data.global.tickRate).toBeGreaterThan(55);
    expect(imp.stunUntil - state.tick).toBeGreaterThan(550);
    // Aturdido, el Imp no se mueve.
    const ix = imp.x;
    run(state, data, 30);
    expect(imp.x).toBe(ix);
  });

  it('la Salamandra no se quema con la lava', () => {
    const { state, data, at } = poolWorld('lava');
    const n = at(20, 21);
    dig(state, data, n);
    const s = spawn(state, data, 1, 'salamander', 20.5, 21.5);
    for (let k = 0; k < 40 && state.terrain[n] !== T(data, 'lava'); k++) {
      s.x = 20.5;
      s.y = 21.5;
      run(state, data, 1);
    }
    run(state, data, 1);
    expect(state.creatures.some((c) => c.id === s.id)).toBe(true);
  });

  it('solo se inunda lo que se excava junto al líquido; los tiles ya abiertos no', () => {
    const { state, data, at } = poolWorld('water');
    dig(state, data, at(20, 21));
    run(state, data, 40);
    expect(state.terrain[at(20, 21)]).toBe(T(data, 'water'));
    expect(state.terrain[at(20, 22)]).toBe(T(data, 'neutralFloor'));
    // Pero si se excava junto al agua nueva, también se inunda.
    dig(state, data, at(21, 21));
    run(state, data, 40);
    expect(state.terrain[at(21, 21)]).toBe(T(data, 'water'));
  });

  it('el pozo oculto se manda al cliente como tierra', () => {
    const { state, data, pool, earth } = poolWorld('lava');
    expect(apparentTerrain(state, rulesOf(data), pool)).toBe(earth);
    expect(state.terrain[pool]).toBe(T(data, 'lava'));
  });
});

describe('oro que reaparece', () => {
  it('sin oro en el mapa, cada 3 minutos una tierra al azar se vuelve veta', () => {
    const { state, data } = duel();
    expect(data.global.goldRespawn.intervalSeconds).toBe(180);
    const gold = T(data, 'goldVein');
    const earth = T(data, 'earth');
    // Aún hay oro: no aparece nada.
    const before = state.terrain.filter((t) => t === gold).length;
    run(state, data, 1810);
    expect(state.terrain.filter((t) => t === gold).length).toBe(before);
    // Se mina todo.
    for (let i = 0; i < state.terrain.length; i++)
      if (state.terrain[i] === gold) state.terrain[i] = earth;
    run(state, data, 15);
    expect(state.goldRespawnAt).toBeGreaterThan(state.tick);
    const events = run(state, data, 1800);
    const tiles = state.terrain.flatMap((t, i) => (t === gold ? [i] : []));
    expect(tiles).toHaveLength(1);
    expect(state.goldLeft[tiles[0]!]).toBe(data.terrain[gold]!.goldPerTile);
    expect(state.hiddenPools).not.toContain(tiles[0]);
    expect(events.some((e) => e.type === 'goldAppeared')).toBe(true);
    // Y sigue: otra a los 3 minutos siguientes.
    run(state, data, 1800);
    expect(state.terrain.filter((t) => t === gold).length).toBe(2);
  });

  it('dig con comando en un pozo oculto se acepta como si fuera tierra', () => {
    const { state, data, pool } = poolWorld('water');
    const x = pool % state.width;
    const y = Math.floor(pool / state.width);
    // No toca suelo caminable, así que no se acepta por eso, no por ser un pozo: igual que una tierra.
    const res = applyCommand(state, data, 1, { type: 'dig', tiles: [{ x, y }] });
    state.terrain[pool] = T(data, 'earth');
    state.hiddenPools = [];
    const same = applyCommand(state, data, 1, { type: 'dig', tiles: [{ x, y }] });
    expect(res).toEqual(same);
  });
});
