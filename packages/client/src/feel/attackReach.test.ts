import { describe, expect, it } from 'vitest';
import { attackReach, newCreature, rulesOf } from '@dm/shared';
import { loadGameData } from '../data/loadGameData';
import { Sandbox } from '../sandbox/sandbox';
import { SWING_SECONDS, angleOff, crosshairOf, reachOf, swingOf, swingPose } from './attackReach';

const data = loadGameData();
const rules = rulesOf(data);

describe('alcance al poseer', () => {
  it('angleOff: 0 de frente y π detrás (rumbo (sin f, cos f))', () => {
    const c = { x: 0, y: 0, facing: 0 };
    expect(angleOff(c, 0, 1)).toBeCloseTo(0, 6);
    expect(angleOff(c, 0, -1)).toBeCloseTo(Math.PI, 6);
    expect(angleOff(c, 1, 0)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('un trazo a distancia va al enemigo a tiro; uno cuerpo a cuerpo, a su alcance de frente', () => {
    const inReach = [
      { kind: 'creature' as const, id: 2, x: 0, y: -2 },
      { kind: 'imp' as const, id: 3, x: 0.5, y: 2 },
    ];
    const c = { x: 0, y: 0, facing: 0 };
    const ranged = swingOf(c, { reach: 3, ranged: true, inReach }, 5);
    // El de delante gana al de detrás aunque estén a la misma distancia.
    expect([ranged.toX, ranged.toY]).toEqual([0.5, 2]);
    const melee = swingOf(c, { reach: 1.2, ranged: false, inReach }, 5);
    expect(melee.toX).toBeCloseTo(0, 6);
    expect(melee.toY).toBeCloseTo(1.2, 6);
  });

  it('el destello se abre deprisa y se apaga en SWING_SECONDS', () => {
    const s = swingOf({ x: 0, y: 0, facing: 0 }, { reach: 1, ranged: false, inReach: [] }, 10);
    expect(swingPose(s, 10)).toMatchObject({ sweep: 0, alpha: 1, done: false });
    expect(swingPose(s, 10 + SWING_SECONDS / 2).sweep).toBe(1);
    expect(swingPose(s, 10 + SWING_SECONDS + 0.001).done).toBe(true);
  });

  it('reachOf da el alcance de la especie y solo los enemigos dentro', () => {
    const state = new Sandbox(data, 1).state;
    const c = newCreature(state, rules, 1, 'goblin', 9 * 64 + 9);
    c.facing = 0;
    const reach = attackReach(rules, c);
    const near = newCreature(state, rules, 2, 'goblin', 9 * 64 + 9);
    near.y = c.y + reach * 0.8;
    const far = newCreature(state, rules, 2, 'goblin', 9 * 64 + 9);
    far.y = c.y + reach * 1.5;
    state.creatures.push(c, near, far);
    const r = reachOf(state, rules, c);
    expect(r.reach).toBe(reach);
    expect(r.ranged).toBe(false);
    expect(r.inReach.map((e) => e.id)).toEqual([near.id]);
  });

  it('la mira se enciende con un enemigo a tiro, y más si está delante', () => {
    const c = { x: 0, y: 0, facing: 0 };
    const at = (x: number, y: number) => [{ kind: 'creature' as const, id: 1, x, y }];
    expect(crosshairOf(c, [])).toBe('none');
    expect(crosshairOf(c, at(0, 1))).toBe('front');
    expect(crosshairOf(c, at(0, -1))).toBe('reach');
  });
});
