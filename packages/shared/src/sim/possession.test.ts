import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { attractionCandidates } from './portal';
import { rulesOf } from './rules';
import { step } from './step';
import { buildRooms, duel, run, spawn } from './testUtils';
import type { MatchState, Room, SimEvent } from './types';

/** Sala falsa de `tiles` tiles (solo cuenta su nivel), del jugador 1. */
function fakeRoom(state: MatchState, type: string, tiles: number, id = 900): Room {
  const room: Room = {
    id,
    type,
    owner: 1,
    tiles: Array.from({ length: tiles }, (_, k) => 60 * state.width + k),
    timer: 0,
    stock: 0,
    piglets: 0,
    pigletTimer: 0,
  };
  state.rooms.push(room);
  return room;
}

/** Partida con un Troll propio poseído en suelo libre. */
function possessed() {
  const { state, data } = duel();
  buildRooms(state, data, ['lair']);
  fakeRoom(state, 'temple', 10);
  const c = spawn(state, data, 1, 'troll', 5.5, 15.5);
  state.players[0]!.mana = 1500;
  const res = applyCommand(state, data, 1, { type: 'castSpell', spell: 'possess', creature: c.id });
  expect(res.ok).toBe(true);
  step(state, data);
  return { state, data, c };
}

describe('Poseer', () => {
  it('pide un Templo de nivel 10', () => {
    const { state, data } = duel();
    const c = spawn(state, data, 1, 'troll', 5.5, 8.5);
    state.players[0]!.mana = 1500;
    const cmd = { type: 'castSpell', spell: 'possess', creature: c.id } as const;
    expect(applyCommand(state, data, 1, cmd)).toEqual({ ok: false, error: 'REQUIRES_ROOM' });
    fakeRoom(state, 'temple', 10);
    expect(applyCommand(state, data, 1, cmd).ok).toBe(true);
  });

  it('la criatura poseída deja su IA y se mueve, gira y se desliza según manda el jugador', () => {
    const { state, data, c } = possessed();
    expect(state.players[0]!.possessId).toBe(c.id);
    c.facing = Math.PI / 2; // mirando hacia +x
    const x0 = c.x;
    const y0 = c.y;
    applyCommand(state, data, 1, { type: 'possessMove', forward: 1, strafe: 0, turn: 0 });
    run(state, data, 10);
    expect(c.x).toBeGreaterThan(x0 + 1);
    expect(Math.abs(c.y - y0)).toBeLessThan(0.05);
    expect(c.goal).toBe('none');
    // Girar cambia el rumbo; parar la deja quieta.
    applyCommand(state, data, 1, { type: 'possessMove', forward: 0, strafe: 0, turn: 1 });
    const f0 = c.facing;
    run(state, data, 5);
    expect(c.facing).toBeLessThan(f0);
    applyCommand(state, data, 1, { type: 'possessMove', forward: 0, strafe: 0, turn: 0 });
    run(state, data, 1);
    const x1 = c.x;
    run(state, data, 10);
    expect(c.x).toBe(x1);
  });

  it('no atraviesa los muros', () => {
    const { state, data, c } = possessed();
    c.facing = Math.PI; // hacia −y (las filas de arriba)
    applyCommand(state, data, 1, { type: 'possessMove', forward: 1, strafe: 0, turn: 0 });
    run(state, data, 200);
    const tile = Math.floor(c.y) * state.width + Math.floor(c.x);
    expect(rulesOf(data).walkable[state.terrain[tile] as number]).toBe(true);
  });

  it('ataca al enemigo que tiene a su alcance con la acción 0, respetando su ritmo de ataque', () => {
    const { state, data, c } = possessed();
    const e = spawn(state, data, 2, 'goblin', c.x + 0.8, c.y);
    e.goal = 'none';
    const hp = e.hp;
    applyCommand(state, data, 1, { type: 'possessAct', slot: 0 });
    const events = run(state, data, 1);
    expect(e.hp).toBeLessThan(hp);
    expect(events.some((ev: SimEvent) => ev.type === 'hit')).toBe(true);
    const after = e.hp;
    applyCommand(state, data, 1, { type: 'possessAct', slot: 0 });
    run(state, data, 1);
    expect(e.hp).toBe(after);
  });

  it('X (unpossess) la suelta, y si cae derrotada la posesión acaba sola', () => {
    const { state, data, c } = possessed();
    applyCommand(state, data, 1, { type: 'unpossess' });
    run(state, data, 1);
    expect(state.players[0]!.possessId).toBe(0);
    state.players[0]!.cooldowns = {};
    applyCommand(state, data, 1, { type: 'castSpell', spell: 'possess', creature: c.id });
    run(state, data, 1);
    expect(state.players[0]!.possessId).toBe(c.id);
    c.hp = 0;
    run(state, data, 2);
    expect(state.players[0]!.possessId).toBe(0);
  });

  it('rechaza mover o actuar sin poseer y valores fuera de −1..1', () => {
    const { state, data } = duel();
    expect(
      applyCommand(state, data, 1, { type: 'possessMove', forward: 1, strafe: 0, turn: 0 }),
    ).toEqual({ ok: false, error: 'INVALID_TARGET' });
    expect(
      applyCommand(state, data, 1, { type: 'possessMove', forward: 2, strafe: 0, turn: 0 }),
    ).toEqual({ ok: false, error: 'INVALID_COMMAND' });
    expect(applyCommand(state, data, 1, { type: 'possessAct', slot: 0 })).toEqual({
      ok: false,
      error: 'INVALID_TARGET',
    });
  });
});

describe('Casino de nivel 10: Arqueros bandidos', () => {
  it('con el Casino de nivel 10 llegan Arqueros (a 3 tiles) en vez de Bandidos', () => {
    const { state, data } = duel();
    buildRooms(state, data, ['lair']);
    const rules = rulesOf(data);
    const casino = fakeRoom(state, 'casino', 9);
    const portal = state.rooms.find((r) => r.type === 'portal' && r.owner === 1)!.tiles[0]!;
    const types = () => attractionCandidates(state, rules, 1, portal).candidates.map((x) => x.type);
    expect(types()).toContain('bandit');
    expect(types()).not.toContain('banditArcher');
    casino.tiles.push(60 * state.width + 20);
    expect(types()).not.toContain('bandit');
    expect(types()).toContain('banditArcher');
    expect(rules.creatureDefs['banditArcher']!.base.range).toBe(3);
  });
});

describe('oro de las salas de nivel 10', () => {
  it('la Tesorería de nivel 10 da 100 cada 10 s y el Casino de nivel 10, 300 cada 25 s', () => {
    const { state, data } = duel();
    const me = state.players[0]!;
    me.gold = 0;
    fakeRoom(state, 'treasury', 10, 901);
    fakeRoom(state, 'casino', 10, 902);
    run(state, data, 100);
    expect(me.gold).toBe(100);
    run(state, data, 150);
    expect(me.gold).toBe(100 * 2 + 300);
  });

  it('con nivel 9 no da nada', () => {
    const { state, data } = duel();
    const me = state.players[0]!;
    me.gold = 0;
    fakeRoom(state, 'treasury', 9, 901);
    run(state, data, 300);
    expect(me.gold).toBe(0);
  });
});
