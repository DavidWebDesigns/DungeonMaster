import { describe, expect, it } from 'vitest';
import { hashState } from '../sim/hashState';
import { replay } from '../sim/replay';
import { createMatch } from '../sim/createMatch';
import { loadData } from '../sim/testUtils';
import { createBot } from './bot';
import { newCreature } from '../sim/portal';
import { rulesOf } from '../sim/rules';
import { planDig } from './knowledge';
import { playBotMatch } from './match';

const data = loadData();
const SLOW = 300_000;

describe('planDig', () => {
  it('encuentra el camino más corto hasta una veta y lista solo los muros que hay que excavar, en orden', () => {
    const state = createMatch({ playerCount: 2 }, data, 3);
    const vein = (t: number) => data.terrain[state.terrain[t] as number]?.goldPerTile !== undefined;
    const path = planDig(state, data, 1, vein);
    expect(path).not.toBeNull();
    expect(path!.tiles.length).toBeGreaterThan(0);
    // Todo lo que hay que excavar es muro o veta; el último tile es una veta.
    for (const t of path!.tiles)
      expect(data.terrain[state.terrain[t] as number]!.walkable).toBe(false);
    expect(vein(path!.tiles.at(-1)!)).toBe(true);
    // Cada tile toca al anterior (o a suelo propio, el primero).
    const w = state.width;
    path!.tiles.slice(1).forEach((t, i) => {
      const p = path!.tiles[i]!;
      expect(Math.abs((t % w) - (p % w)) + Math.abs(Math.floor(t / w) - Math.floor(p / w))).toBe(1);
    });
  });

  it('devuelve null si el objetivo no existe', () => {
    const state = createMatch({ playerCount: 2 }, data, 3);
    expect(planDig(state, data, 1, () => false)).toBeNull();
  });

  it('no atraviesa roca sólida: un objetivo que solo es roca no se alcanza', () => {
    const state = createMatch({ playerCount: 2 }, data, 3);
    // Roca según el plano público del mapa ('#').
    const path = planDig(
      state,
      data,
      1,
      (t) => data.map.rows[Math.floor(t / state.width)]![t % state.width] === '#',
    );
    expect(path).toBeNull();
  });
});

describe('el bot', () => {
  it('decide una vez por segundo y no hace nada si la partida terminó o ya está eliminado', () => {
    const state = createMatch({ playerCount: 2 }, data, 3);
    const bot = createBot(1, 7);
    let decisions = 0;
    for (let t = 0; t < 20; t++) {
      state.tick = t;
      if (bot.act(state, data).length > 0) decisions++;
    }
    expect(decisions).toBeLessThanOrEqual(2);
    state.status = 'ended';
    for (let t = 0; t < 20; t++) {
      state.tick = t;
      expect(bot.act(state, data)).toEqual([]);
    }
  });

  it(
    'juega 12 minutos sin que la simulación rechace ni un solo comando',
    () => {
      const r = playBotMatch(data, { players: 2, seed: 11, maxTicks: 7200 });
      expect(r.rejected).toEqual({});
      expect(r.commands).toBeGreaterThan(100);
    },
    SLOW,
  );

  it(
    'monta la base: construye Guarida, Criadero, Sala de entrenamiento y Biblioteca y cría criaturas',
    () => {
      const r = playBotMatch(data, { players: 2, seed: 11, maxTicks: 7200 });
      for (const p of r.state.players) {
        const types = r.state.rooms.filter((x) => x.owner === p.id).map((x) => x.type);
        for (const t of ['lair', 'hatchery', 'trainingRoom', 'library'])
          expect(types, `P${p.id} sin ${t}`).toContain(t);
        expect(r.state.creatures.filter((c) => c.owner === p.id).length).toBeGreaterThanOrEqual(3);
        expect(r.state.imps.filter((i) => i.owner === p.id).length).toBeGreaterThanOrEqual(6);
      }
    },
    SLOW,
  );

  it(
    'es determinista y su partida se reproduce exactamente desde el registro de comandos',
    () => {
      const a = playBotMatch(data, { players: 2, seed: 21, maxTicks: 6000 });
      const b = playBotMatch(data, { players: 2, seed: 21, maxTicks: 6000 });
      expect(hashState(a.state)).toBe(hashState(b.state));
      const log = JSON.parse(JSON.stringify(a.state.log));
      const again = replay({ playerCount: 2 }, data, 21, log, 6000);
      expect(hashState(again)).toBe(hashState(a.state));
      const other = playBotMatch(data, { players: 2, seed: 22, maxTicks: 6000 });
      expect(hashState(other.state)).not.toBe(hashState(a.state));
    },
    SLOW,
  );

  it(
    'una partida completa de 2 bots termina sin errores',
    () => {
      const r = playBotMatch(data, { players: 2, seed: 5 });
      expect(r.rejected).toEqual({});
      expect(r.state.result).not.toBeNull();
      expect(r.state.status).toBe('ended');
    },
    SLOW,
  );

  it(
    'con la base montada hace crecer salas, construye las que piden otras y pone defensas en su frontera',
    () => {
      const r = playBotMatch(data, { players: 2, seed: 11, maxTicks: 12000 });
      expect(r.rejected).toEqual({});
      const p = r.state.players[0]!;
      const rooms = r.state.rooms.filter((x) => x.owner === p.id);
      const types = rooms.map((x) => x.type);
      expect(types).toContain('workshop');
      // Las salas crecen más allá de las cuatro de 3×3 del principio (36 tiles): cuenta el total, no una sala concreta.
      const built = rooms
        .filter((x) => x.type !== 'heart' && x.type !== 'portal' && x.type !== 'treasury')
        .reduce((n, x) => n + x.tiles.length, 0);
      expect(built).toBeGreaterThanOrEqual(45);
      const defenses = r.state.traps.filter((t) => t.owner === p.id);
      expect(defenses.length).toBeGreaterThanOrEqual(3);
      expect(defenses.some((t) => t.type === 'basicDoor' || t.type === 'reinforcedDoor')).toBe(
        true,
      );
    },
    SLOW,
  );

  it('si sus criaturas en combate van perdiendo, lanza Retirada sobre ellas y deja de atacar un rato', () => {
    const state = createMatch({ playerCount: 2 }, data, 3);
    const p = state.players[0]!;
    p.mana = 1500;
    const heart = state.rooms.find((r) => r.owner === 1 && r.type === 'heart')!;
    const t = heart.tiles[0]!;
    const x = (t % state.width) + 0.5;
    const y = Math.floor(t / state.width) - 1.5;
    for (let k = 0; k < 4; k++) {
      const c = newCreature(
        state,
        rulesOf(data),
        1,
        'goblin',
        Math.floor(y) * state.width + Math.floor(x),
      );
      c.hp = 5;
      c.goal = 'combat';
      state.creatures.push(c);
    }
    const bot = createBot(1, 7, { thinkEveryTicks: 1, mistakeChance: 0 });
    const cmds = bot.act(state, data);
    expect(cmds.some((c) => c.type === 'castSpell' && c.spell === 'retreat')).toBe(true);
    expect(bot.memory().regroupUntil).toBeGreaterThan(state.tick);
  });

  it('abofetea a un Imp que holgazanea si hay trabajo marcado sin hacer', () => {
    const state = createMatch({ playerCount: 2 }, data, 3);
    const imp = state.imps.find((i) => i.owner === 1)!;
    imp.loafUntil = state.tick + 500;
    state.tasks.push({
      id: state.nextTaskId++,
      owner: 1,
      kind: 'dig',
      tile: 0,
      reservedBy: 0,
      blockedVersion: -1,
      auto: false,
    });
    const bot = createBot(1, 7, { thinkEveryTicks: 1, mistakeChance: 0 });
    expect(bot.act(state, data)).toContainEqual({ type: 'slap', id: imp.id, kind: 'imp' });
  });

  it('con el ejército listo para atacar, excava primero hacia la base del rival', () => {
    const state = createMatch({ playerCount: 2 }, data, 3);
    const rules = rulesOf(data);
    const heart = state.rooms.find((r) => r.owner === 1 && r.type === 'heart')!;
    for (let k = 0; k < 8; k++) {
      const c = newCreature(state, rules, 1, 'goblin', heart.tiles[0]!);
      c.level = 3;
      state.creatures.push(c);
    }
    const bot = createBot(1, 7, { thinkEveryTicks: 1, mistakeChance: 0, attackArmy: 8 });
    const dig = bot.act(state, data).find((c) => c.type === 'dig');
    expect(dig).toBeDefined();
    const enemy = data.map.bases.find(
      (b) => b.slot === state.players.find((p) => p.id === 2)!.slot,
    )!.heart;
    const tiles = (dig as { tiles: Array<{ x: number; y: number }> }).tiles;
    const dist = (t: { x: number; y: number }) => Math.abs(t.x - enemy.x) + Math.abs(t.y - enemy.y);
    expect(dist(tiles.at(-1)!)).toBeLessThan(dist(tiles[0]!));
  });

  it('con useHaste, al atacar acelera a su criatura más fuerte que pelea; sin él, no', () => {
    const make = () => {
      const state = createMatch({ playerCount: 2 }, data, 3);
      state.players[0]!.mana = 1500;
      const heart = state.rooms.find((r) => r.owner === 1 && r.type === 'heart')!;
      const army = Array.from({ length: 8 }, (_, k) => {
        const c = newCreature(state, rulesOf(data), 1, 'goblin', heart.tiles[0]!);
        c.level = k === 3 ? 6 : 3;
        c.goal = 'combat';
        state.creatures.push(c);
        return c;
      });
      return { state, best: army[3]! };
    };
    const a = make();
    const fast = createBot(1, 7, { thinkEveryTicks: 1, mistakeChance: 0, useHaste: true });
    expect(fast.act(a.state, data)).toContainEqual({
      type: 'castSpell',
      spell: 'haste',
      creature: a.best.id,
    });
    const b = make();
    const plain = createBot(1, 7, { thinkEveryTicks: 1, mistakeChance: 0 });
    expect(
      plain.act(b.state, data).some((c) => c.type === 'castSpell' && c.spell === 'haste'),
    ).toBe(false);
  });
});
