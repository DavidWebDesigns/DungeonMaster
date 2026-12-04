import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { isDowned, prisonFreeCells } from './bodies';
import { rulesOf } from './rules';
import { step } from './step';
import { buildRooms, duel, ROOM_SPOTS, run, spawn } from './testUtils';
import type { Creature, MatchState, SimEvent } from './types';
import type { DataSet } from '../data';

/** La Prisión va en el sitio del Templo de las pruebas (3×3, 9 celdas). */
const PRISON = ROOM_SPOTS.temple;

/** Partida con Guarida, Biblioteca, Cementerio, Cámara de tortura (opcional) y Prisión del jugador 1. */
function world(withTorture = true) {
  const m = duel();
  m.data.global.portal.attractIntervalSeconds = 100000;
  m.data.economy.paydayIntervalSeconds = 100000;
  m.data.economy.hunger.risePerSecond = 0.0001;
  m.data.economy.sleep.risePerSecond = 0.0001;
  m.data.global.imps.loaf.chance = 0;
  m.data.economy.wanderRadius = 0;
  buildRooms(
    m.state,
    m.data,
    withTorture
      ? ['lair', 'library', 'graveyard', 'tortureChamber']
      : ['lair', 'library', 'graveyard'],
  );
  const res = applyCommand(m.state, m.data, 1, {
    type: 'buildRoom',
    room: 'prison',
    rect: { ...PRISON },
  });
  if (!res.ok) throw new Error(`no se pudo construir la Prisión: ${res.error}`);
  step(m.state, m.data);
  m.state.imps = m.state.imps.filter((i) => i.owner === 1);
  return { ...m, rules: rulesOf(m.data) };
}

function defeated(state: MatchState, data: DataSet): Creature {
  const e = spawn(state, data, 2, 'goblin', 9.5, 13.5);
  e.hp = 0;
  run(state, data, 1);
  return e;
}

const roomTypeUnder = (state: MatchState, c: Creature) =>
  state.rooms.find((r) => r.id === state.roomAt[Math.floor(c.y) * state.width + Math.floor(c.x)])
    ?.type;

const kinds = (events: SimEvent[], type: SimEvent['type']) => events.filter((e) => e.type === type);

function untilJailed(state: MatchState, data: DataSet, e: Creature): SimEvent[] {
  const events: SimEvent[] = [];
  for (let n = 0; n < 600 && e.prisonerOf === 0; n++) events.push(...step(state, data));
  return events;
}

describe('Prisión', () => {
  it('con celdas libres, los Imps llevan a la enemiga derrotada a la Prisión antes que a la Cámara de tortura', () => {
    const { state, data, rules } = world();
    expect(prisonFreeCells(state, rules, 1)).toBe(9);
    const e = defeated(state, data);
    const events = untilJailed(state, data, e);
    expect(e.prisonerOf).toBe(1);
    expect(roomTypeUnder(state, e)).toBe('prison');
    expect(kinds(events, 'creatureImprisoned')).toEqual([
      expect.objectContaining({ playerId: 1, victimOwner: 2, creatureId: e.id, seconds: 120 }),
    ]);
    expect(prisonFreeCells(state, rules, 1)).toBe(8);
  });

  it('a los 2 minutos muere de hambre y se levanta al momento como Esqueleto del captor, sin cadáver', () => {
    const { state, data } = world();
    const e = defeated(state, data);
    untilJailed(state, data, e);
    run(state, data, 1150);
    expect(state.creatures.includes(e)).toBe(true);
    expect(isDowned(e)).toBe(true);
    const events = run(state, data, 100);
    expect(state.creatures.includes(e)).toBe(false);
    expect(kinds(events, 'creatureDied')).toEqual([
      expect.objectContaining({ creatureId: e.id, playerId: 2, cause: 'starvation' }),
    ]);
    const rose = kinds(events, 'skeletonRose');
    expect(rose).toEqual([expect.objectContaining({ playerId: 1 })]);
    expect(state.creatures.some((c) => c.owner === 1 && c.type === 'skeleton')).toBe(true);
    expect(state.corpses.filter((b) => b.origin === 2 && b.buriedIn === 0)).toHaveLength(0);
  });

  it('sin sitio en la mazmorra del captor queda el cadáver, que va al Cementerio', () => {
    const { state, data } = world();
    data.global.maxCreaturesPerPlayer = 0;
    const e = defeated(state, data);
    untilJailed(state, data, e);
    const events = run(state, data, 1300);
    expect(state.creatures.includes(e)).toBe(false);
    expect(kinds(events, 'skeletonRose')).toHaveLength(0);
    expect(state.corpses.some((b) => b.origin === 2)).toBe(true);
  });

  it('con la Prisión llena va a la Cámara de tortura', () => {
    const { state, data, rules } = world();
    data.rooms.find((r) => r.id === 'prison')!.prisonersPerTile = 0.1; // 9 tiles: menos de 1 celda
    expect(prisonFreeCells(state, rules, 1)).toBe(0);
    const e = defeated(state, data);
    untilJailed(state, data, e);
    expect(e.prisonerOf).toBe(1);
    expect(roomTypeUnder(state, e)).toBe('tortureChamber');
  });

  it('sin Cámara de tortura, con la Prisión llena no se la llevan', () => {
    const { state, data } = world(false);
    data.rooms.find((r) => r.id === 'prison')!.prisonersPerTile = 0.1;
    defeated(state, data);
    run(state, data, 30);
    expect(state.tasks.some((t) => t.kind === 'rescue')).toBe(false);
  });

  it('si se vende la Prisión, la presa vuelve a estar derrotada y suelta', () => {
    const { state, data } = world(false);
    const e = defeated(state, data);
    untilJailed(state, data, e);
    expect(e.prisonerOf).toBe(1);
    expect(
      applyCommand(state, data, 1, { type: 'sellRoom', tile: { x: PRISON.x, y: PRISON.y } }).ok,
    ).toBe(true);
    run(state, data, 1);
    expect(state.rooms.some((r) => r.type === 'prison')).toBe(false);
    expect(e.prisonerOf).toBe(0);
    expect(isDowned(e)).toBe(true);
    expect(e.downedUntil - state.tick).toBeGreaterThan(500);
  });
});
