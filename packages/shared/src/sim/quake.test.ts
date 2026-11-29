import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { step } from './step';
import { duel, run } from './testUtils';
import type { MatchState, Trap } from './types';
import type { DataSet } from '../data';

/** Trampa construida de `owner` en (x, y). */
function trapOf(
  state: MatchState,
  data: DataSet,
  owner: number,
  type: string,
  x: number,
  y: number,
) {
  const def = data.traps.find((d) => d.id === type)!;
  const t: Trap = {
    id: state.nextTrapId++,
    type,
    owner,
    tile: y * state.width + x,
    built: true,
    readyAt: 1e9,
    hp: def.hp,
    usesLeft: 0,
    revealed: false,
    level: 1,
  };
  state.traps.push(t);
  return t;
}

/** Hace visible al jugador 1 todo el mapa (el Temblor se lanza a un tile a la vista). */
function castQuake(state: MatchState, data: DataSet, x: number, y: number) {
  state.players[0]!.mana = 1500;
  // Una criatura propia junto al objetivo, para verlo.
  return applyCommand(state, data, 1, { type: 'castSpell', spell: 'quake', target: { x, y } });
}

describe('Temblor', () => {
  it('cuesta 1.000 de maná, tiene 5 minutos de enfriamiento y no toca lo propio', () => {
    const { state, data } = duel();
    const spell = data.spells.find((s) => s.id === 'quake')!;
    expect(spell).toMatchObject({ mana: 1000, cooldownSeconds: 300 });
    const own = trapOf(state, data, 1, 'stoneWall', 5, 8);
    expect(castQuake(state, data, 4, 8).ok).toBe(true);
    step(state, data);
    expect(state.players[0]!.cooldowns['quake']).toBe(state.tick - 1 + 3000);
    run(state, data, 300);
    expect(own.hp).toBe(15000);
  });

  it('en 30 s quita la mitad de la vida máxima a las estructuras enemigas del círculo, y no a las de fuera', () => {
    const { state, data } = duel();
    const inside = trapOf(state, data, 2, 'stoneWall', 6, 8);
    const edge = trapOf(state, data, 2, 'basicDoor', 4, 4);
    const outside = trapOf(state, data, 2, 'stoneWall', 4, 15);
    expect(castQuake(state, data, 4, 8).ok).toBe(true);
    run(state, data, 150);
    expect(inside.hp).toBeCloseTo(15000 * 0.75, 0);
    run(state, data, 200);
    expect(inside.hp).toBeCloseTo(15000 * 0.5, 0);
    expect(edge.hp).toBeCloseTo(1500 * 0.5, 0);
    expect(outside.hp).toBe(15000);
    expect(state.quakes).toEqual([]);
  });

  it('rompe una estructura que ya estaba muy dañada', () => {
    const { state, data } = duel();
    const door = trapOf(state, data, 2, 'basicDoor', 5, 8);
    door.hp = 300;
    castQuake(state, data, 4, 8);
    const events = run(state, data, 300);
    expect(state.traps).not.toContain(door);
    expect(events.some((e) => e.type === 'trapDestroyed' && e.tile === door.tile)).toBe(true);
  });
});
