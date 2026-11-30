import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { impLevelFactor } from './creatureStats';
import { rulesOf } from './rules';
import { setTask, taskPriority } from './tasks';
import { buildRooms, duel, run, spawn } from './testUtils';
import type { Creature, MatchState } from './types';
import type { DataSet } from '../data';

/** Guarida y Cámara de tortura del jugador 1; solo quedan sus Imps y no holgazanean. */
function world() {
  const m = duel();
  m.data.economy.paydayIntervalSeconds = 100000;
  m.data.economy.hunger.risePerSecond = 0.0001;
  m.data.economy.sleep.risePerSecond = 0.0001;
  m.data.global.imps.loaf.chance = 0;
  buildRooms(m.state, m.data, ['lair', 'tortureChamber']);
  m.state.imps = m.state.imps.filter((i) => i.owner === 1);
  return m;
}

function downed(state: MatchState, data: DataSet, owner: number, x: number, y: number): Creature {
  const c = spawn(state, data, owner, 'goblin', x, y);
  c.hp = 0;
  // Un tick para quedar derrotada y otro para que salga la tarea de llevársela.
  run(state, data, 2);
  expect(c.downedUntil).toBeGreaterThan(0);
  return c;
}

const rescueOf = (state: MatchState, c: Creature) =>
  state.tasks.find((t) => t.kind === 'rescue' && t.bodyId === c.id);

describe('Imps y criaturas derrotadas', () => {
  it('la bofetada a un Imp con oro junto a un enemigo derrotado lo manda a por él (y conserva el oro)', () => {
    const { state, data } = world();
    const e = downed(state, data, 2, 6.5, 14.5);
    const [near, ...rest] = state.imps;
    // Los demás Imps, lejos y quietos: el cuerpo lo tiene reservado uno de ellos.
    for (const o of rest) {
      o.x = 3.5;
      o.y = 3.5;
    }
    rescueOf(state, e)!.reservedBy = rest[0]!.id;
    rest[0]!.taskId = rescueOf(state, e)!.id;
    rest[0]!.goal = 'task';
    near!.x = 6.5;
    near!.y = 13.5;
    near!.carry = 50;
    near!.goal = 'haul';
    near!.mode = 'needPath';
    expect(applyCommand(state, data, 1, { type: 'slap', id: near!.id, kind: 'imp' }).ok).toBe(true);
    run(state, data, 1);
    expect(rescueOf(state, e)?.reservedBy).toBe(near!.id);
    expect(rest[0]!.taskId).not.toBe(rescueOf(state, e)!.id);
    expect(near!.carry).toBe(50);
    run(state, data, 150);
    expect(e.prisonerOf).toBe(1);
  });

  it('soltar un Imp junto a un enemigo derrotado lo manda a por él aunque haya tareas más cerca', () => {
    const { state, data } = world();
    const e = downed(state, data, 2, 6.5, 14.5);
    const imp = state.imps[0]!;
    state.imps = [imp];
    imp.carry = 20;
    setTask(state, 1, 'dig', 4 * state.width + 11);
    expect(applyCommand(state, data, 1, { type: 'pickUp', id: imp.id, kind: 'imp' }).ok).toBe(true);
    run(state, data, 1);
    expect(applyCommand(state, data, 1, { type: 'drop', tile: { x: 6, y: 13 } }).ok).toBe(true);
    run(state, data, 1);
    expect(rescueOf(state, e)?.reservedBy).toBe(imp.id);
    run(state, data, 150);
    expect(e.prisonerOf).toBe(1);
  });

  it('salvar a una criatura propia va antes que llevarse a un enemigo', () => {
    const { state, data } = world();
    const ally = downed(state, data, 1, 6.5, 14.5);
    const enemy = downed(state, data, 2, 7.5, 14.5);
    expect(taskPriority(rescueOf(state, ally)!, state)).toBeLessThan(
      taskPriority(rescueOf(state, enemy)!, state),
    );
    expect(taskPriority(rescueOf(state, enemy)!, state)).toBeLessThan(
      taskPriority({ ...rescueOf(state, enemy)!, kind: 'dig' }, state),
    );
  });

  it('un Imp ocupado (o que holgazanea) lo deja todo para llevar a la Guarida a una criatura propia derrotada', () => {
    const { state, data } = world();
    const imp = state.imps[0]!;
    state.imps = [imp];
    setTask(state, 1, 'dig', 4 * state.width + 11);
    run(state, data, 3);
    expect(imp.goal).toBe('task');
    imp.carry = 30;
    const ally = downed(state, data, 1, 6.5, 14.5);
    run(state, data, 1);
    expect(rescueOf(state, ally)?.reservedBy).toBe(imp.id);
    expect(imp.carry).toBe(30);
    run(state, data, 200);
    expect(ally.downedUntil).toBe(0);
    expect(state.creatures.includes(ally)).toBe(true);
  });
});

describe('Imps más rápidos con el nivel', () => {
  it('andan y trabajan más rápido cuanto más nivel tienen', () => {
    const { data } = duel();
    const rules = rulesOf(data);
    const lv = data.global.imps.leveling;
    expect(lv.speedPerLevel).toBeGreaterThan(0);
    expect(lv.workPerLevel).toBeGreaterThan(0);
    expect(impLevelFactor(rules, { level: 1 }, 'speedPerLevel')).toBe(1);
    expect(impLevelFactor(rules, { level: 15 }, 'workPerLevel')).toBeCloseTo(
      1 + 14 * lv.workPerLevel,
      9,
    );
  });

  it('un Imp de nivel 11 recorre más camino en el mismo tiempo que uno de nivel 1', () => {
    const walked = (level: number) => {
      const { state, data } = world();
      const imp = state.imps[0]!;
      state.imps = [imp];
      imp.level = level;
      imp.x = 3.5;
      imp.y = 6.5;
      setTask(state, 1, 'dig', 4 * state.width + 11);
      const x0 = imp.x;
      run(state, data, 8);
      return imp.x - x0;
    };
    const { data } = duel();
    expect(walked(11) / walked(1)).toBeCloseTo(1 + 10 * data.global.imps.leveling.speedPerLevel, 1);
  });
});
