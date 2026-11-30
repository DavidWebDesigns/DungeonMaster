import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { statusOf } from './abilities';
import { step } from './step';
import { buildRooms, duel, spawn } from './testUtils';
import { trapMaxHp } from './traps';
import { rulesOf } from './rules';
import type { Command, MatchState, Room, Trap } from './types';
import type { DataSet } from '../data';

/** Taller de cierto nivel (sala propia con `tiles` tiles, sin dibujar en el mapa: solo cuenta su nivel). */
function workshopLevel(state: MatchState, tiles: number) {
  const ws = state.rooms.find((r) => r.type === 'workshop' && r.owner === 1);
  const fake: Room = {
    id: 900,
    type: 'workshop',
    owner: 1,
    tiles: Array.from({ length: tiles }, (_, k) => 60 * state.width + k),
    timer: 0,
    stock: 0,
    piglets: 0,
    pigletTimer: 0,
  };
  if (ws) state.rooms = state.rooms.filter((r) => r !== ws);
  state.rooms.push(fake);
}

function world() {
  const { state, data } = duel();
  buildRooms(state, data, ['trainingRoom', 'workshop']);
  state.players[0]!.gold = 9000;
  return { state, data };
}

/** Pone una trampa propia ya construida en (x, y). */
function builtTrap(state: MatchState, data: DataSet, type: string, x: number, y: number): Trap {
  const def = data.traps.find((d) => d.id === type)!;
  const t: Trap = {
    id: state.nextTrapId++,
    type,
    owner: 1,
    tile: y * state.width + x,
    built: true,
    readyAt: 0,
    hp: def.hp,
    usesLeft: def.family === 'door' ? 0 : (def.uses ?? 0),
    revealed: false,
    level: 1,
  };
  state.traps.push(t);
  return t;
}

const place = (state: MatchState, data: DataSet, trap: string, x: number, y: number) =>
  applyCommand(state, data, 1, { type: 'buildTrap', trap, tile: { x, y } } as Command);

describe('trampas del Taller de nivel 10', () => {
  it('lanza flechas, lanza llamas, lanza pegamento y nube venenosa piden un Taller de nivel 10', () => {
    const { state, data } = world();
    for (const id of ['arrowTrap', 'flameThrower', 'glueTrap', 'poisonCloud'])
      expect(place(state, data, id, 9, 12), id).toEqual({ ok: false, error: 'REQUIRES_ROOM' });
    workshopLevel(state, 10);
    expect(place(state, data, 'arrowTrap', 9, 12).ok).toBe(true);
  });

  it('el lanza flechas daña solo al enemigo que la dispara, a 3 tiles o menos', () => {
    const { state, data } = world();
    builtTrap(state, data, 'arrowTrap', 9, 12);
    const a = spawn(state, data, 2, 'troll', 9.5, 14.5);
    const b = spawn(state, data, 2, 'troll', 9.5, 15.5);
    const hpA = a.hp;
    const hpB = b.hp;
    step(state, data);
    expect(a.hp).toBe(hpA - 120);
    expect(b.hp).toBe(hpB);
  });

  it('el lanza flechas no llega a 4 tiles', () => {
    const { state, data } = world();
    builtTrap(state, data, 'arrowTrap', 9, 12);
    const far = spawn(state, data, 2, 'troll', 9.5, 16.5);
    const hp = far.hp;
    step(state, data);
    expect(far.hp).toBe(hp);
  });

  it('el lanza flechas hace menos daño por segundo que el lanza llamas', () => {
    const { data } = world();
    const dps = (id: string) => {
      const d = data.traps.find((t) => t.id === id)!;
      if (d.family === 'door' || !('damage' in d.effect)) throw new Error(id);
      return d.effect.damage / d.cooldownSeconds;
    };
    expect(dps('arrowTrap')).toBeLessThan(dps('flameThrower'));
  });

  it('el lanza llamas quema al enemigo del tile siguiente, no a los de detrás ni a los de dos tiles', () => {
    const { state, data } = world();
    builtTrap(state, data, 'flameThrower', 6, 15);
    const front = spawn(state, data, 2, 'troll', 7.5, 15.5);
    const far = spawn(state, data, 2, 'troll', 8.6, 15.5);
    const behind = spawn(state, data, 2, 'troll', 5.0, 15.5);
    const hp = [front.hp, far.hp, behind.hp];
    step(state, data);
    expect(front.hp).toBe(hp[0]! - 300);
    expect(far.hp).toBe(hp[1]);
    expect(behind.hp).toBe(hp[2]);
  });

  it('el lanza pegamento ralentiza a las criaturas enemigas donde cae', () => {
    const { state, data } = world();
    builtTrap(state, data, 'glueTrap', 6, 15);
    const e = spawn(state, data, 2, 'troll', 7.5, 15.5);
    step(state, data);
    expect(statusOf(state, e, 'slow')?.value).toBeCloseTo(-0.6, 5);
    // A dos tiles ya no la dispara.
    const far = spawn(state, data, 2, 'troll', 8.6, 15.5);
    state.traps[0]!.readyAt = 0;
    e.statuses = [];
    e.x = 30.5;
    step(state, data);
    expect(statusOf(state, far, 'slow')).toBeUndefined();
  });
});

describe('mejorar trampas a nivel 2', () => {
  it('pide un Taller de nivel 10, cobra la mitad del precio y da un 50 % más de vida', () => {
    const { state, data } = world();
    const t = builtTrap(state, data, 'spikeTrap', 9, 12);
    const cmd: Command = { type: 'upgradeTrap', tile: { x: 9, y: 12 } };
    expect(applyCommand(state, data, 1, cmd)).toEqual({ ok: false, error: 'REQUIRES_ROOM' });
    workshopLevel(state, 10);
    t.hp = 1000;
    const gold = state.players[0]!.gold;
    expect(applyCommand(state, data, 1, cmd).ok).toBe(true);
    step(state, data);
    expect(t.level).toBe(2);
    expect(trapMaxHp(rulesOf(data), t)).toBe(1800);
    expect(t.hp).toBe(1600);
    expect(state.players[0]!.gold).toBe(gold - 200);
    // Ya mejorada: no se puede otra vez.
    expect(applyCommand(state, data, 1, cmd)).toEqual({ ok: false, error: 'INVALID_TARGET' });
  });

  it('no se mejoran las puertas, las trampas sin construir ni las ajenas', () => {
    const { state, data } = world();
    workshopLevel(state, 10);
    builtTrap(state, data, 'basicDoor', 9, 12);
    const unbuilt = builtTrap(state, data, 'spikeTrap', 9, 13);
    unbuilt.built = false;
    const theirs = builtTrap(state, data, 'spikeTrap', 9, 14);
    theirs.owner = 2;
    for (const y of [12, 13, 14])
      expect(applyCommand(state, data, 1, { type: 'upgradeTrap', tile: { x: 9, y } })).toEqual({
        ok: false,
        error: 'INVALID_TARGET',
      });
  });

  it('los Imps reparan una trampa mejorada hasta su nueva vida máxima', () => {
    const { state, data } = world();
    workshopLevel(state, 10);
    const t = builtTrap(state, data, 'spikeTrap', 9, 12);
    t.level = 2;
    t.hp = 1300;
    for (let i = 0; i < 600; i++) step(state, data);
    expect(t.hp).toBe(1800);
  });
});
