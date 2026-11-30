import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { roomLevelBonus } from './economy';
import { newCreature } from './portal';
import { rulesOf } from './rules';
import { buildRooms, duel, matchAtCorner0, pt, run, send, spawn } from './testUtils';
import type { DataSet } from '../data';

describe('Sala de entrenamiento por nivel y nivel máximo 15', () => {
  it('el nivel máximo de las criaturas es 15', () => {
    const { data } = duel();
    expect(data.progression.maxLevel).toBe(15);
    expect(data.progression.xpToNextLevel).toHaveLength(14);
  });

  it('el bono de experiencia crece con los tiles de la sala: +10 % por tile, +100 % con nivel 10', () => {
    const { data } = duel();
    const rules = rulesOf(data);
    const bonus = rules.roomDefs['trainingRoom']!.trainingXpBonus!;
    const room = (n: number) => ({
      type: 'trainingRoom',
      tiles: Array.from({ length: n }, (_, k) => k),
    });
    expect(roomLevelBonus(rules, room(1), bonus)).toBeCloseTo(0.1, 9);
    expect(roomLevelBonus(rules, room(5), bonus)).toBeCloseTo(0.5, 9);
    expect(roomLevelBonus(rules, room(10), bonus)).toBe(1);
  });

  it('entrenando en una sala de 9 tiles gana un 90 % más de experiencia que sin el bono', () => {
    const xpIn = (mutate: (d: DataSet) => void) => {
      const { state, data } = matchAtCorner0();
      data.global.portal.attractIntervalSeconds = 100000;
      data.economy.hunger.risePerSecond = 0.0001;
      data.economy.sleep.risePerSecond = 0.0001;
      mutate(data);
      buildRooms(state, data, ['lair', 'trainingRoom']); // 3 × 3
      state.players[0]!.gold = 100000;
      const c = spawn(state, data, 1, 'goblin', 3.5, 15.5);
      c.mood = 80;
      run(state, data, 60);
      expect(c.goal).toBe('training');
      const x0 = c.xp;
      run(state, data, 20);
      return c.xp - x0;
    };
    const plain = xpIn((d) => {
      delete d.rooms.find((r) => r.id === 'trainingRoom')!.trainingXpBonus;
    });
    const boosted = xpIn(() => {});
    expect(boosted / plain).toBeCloseTo(1.9, 5);
  });
});

describe('Poseer no vale para los Imps', () => {
  it('rechaza poseer a una criatura de tipo Imp', () => {
    const { state, data } = duel();
    const rules = rulesOf(data);
    state.rooms.push({
      id: 900,
      type: 'temple',
      owner: 1,
      tiles: Array.from({ length: 10 }, (_, k) => 60 * state.width + k),
      timer: 0,
      stock: 0,
      piglets: 0,
      pigletTimer: 0,
    });
    state.players[0]!.mana = 1500;
    const imp = newCreature(state, rules, 1, rules.imp.id, 8 * state.width + 5);
    state.creatures.push(imp);
    expect(
      applyCommand(state, data, 1, { type: 'castSpell', spell: 'possess', creature: imp.id }),
    ).toEqual({ ok: false, error: 'INVALID_TARGET' });
  });
});

describe('Recoger en suelo ajeno', () => {
  it('no se puede coger una criatura ni un Imp que estén en suelo reclamado por otro jugador', () => {
    const { state, data } = duel();
    const c = spawn(state, data, 1, 'goblin', 5.5, 8.5);
    const tile = 8 * state.width + 5;
    const imp = state.imps.find((i) => i.owner === 1)!;
    imp.x = 5.5;
    imp.y = 8.5;
    state.owner[tile] = 2;
    expect(applyCommand(state, data, 1, { type: 'pickUp', id: c.id })).toEqual({
      ok: false,
      error: 'ENEMY_GROUND',
    });
    expect(applyCommand(state, data, 1, { type: 'pickUp', id: imp.id, kind: 'imp' })).toEqual({
      ok: false,
      error: 'ENEMY_GROUND',
    });
    // En suelo propio o sin reclamar, sí.
    state.owner[tile] = 0;
    expect(applyCommand(state, data, 1, { type: 'pickUp', id: c.id }).ok).toBe(true);
  });
});

describe('Bofetada a los Imps: tarea prioritaria a 5 tiles', () => {
  it('borra el objetivo y va a la tarea de más prioridad a 5 tiles o menos, no a una más prioritaria lejana', () => {
    const { state, data } = matchAtCorner0();
    expect(data.global.slap.taskRadiusTiles).toBe(5);
    state.imps = state.imps.filter((i) => i.owner === 1).slice(0, 1);
    const imp = state.imps[0]!;
    send(state, data, 1, { type: 'dig', tiles: [pt(11, 4)] });
    run(state, data, 5);
    expect(imp.goal).toBe('task');
    imp.work = 3;
    // Una excavación cerca (a ~2 tiles) y otra igual de prioritaria pero lejos (fuera del radio).
    send(state, data, 1, { type: 'dig', tiles: [pt(11, 6), pt(11, 13)] });
    imp.x = 10.5;
    imp.y = 6.5;
    applyCommand(state, data, 1, { type: 'slap', id: imp.id, kind: 'imp' });
    run(state, data, 1);
    const t = state.tasks.find((k) => k.id === imp.taskId)!;
    expect(
      Math.abs((t.tile % state.width) - 11) + Math.abs(Math.floor(t.tile / state.width) - 6),
    ).toBeLessThanOrEqual(2);
    expect(imp.work).toBeLessThan(3);
  });
});
