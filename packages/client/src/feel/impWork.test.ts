import { describe, expect, it } from 'vitest';
import { limbPose } from './anim';
import {
  sackScale,
  sackSwing,
  workCueEffects,
  workHitPoint,
  workKindOf,
  workStrikesBetween,
  type WorkCue,
} from './impWork';
import { SOUND_RECIPES } from './sounds';

describe('golpes de trabajo de los Imps', () => {
  it('cada golpe cae justo cuando el brazo baja del todo', () => {
    const phase = 1.3;
    // Busca un golpe y comprueba que el brazo derecho está abajo (lo más hacia delante) en ese instante.
    let t = 0;
    while (workStrikesBetween(t, t + 0.001, phase) === 0) t += 0.001;
    const at = limbPose(t + 0.001, phase, 'work').armR[0];
    const before = limbPose(t - 0.05, phase, 'work').armR[0];
    expect(at).toBeGreaterThan(-0.25);
    expect(at).toBeGreaterThan(before);
  });

  it('un golpe por vuelta, igual troceado en fotogramas que de una vez', () => {
    let n = 0;
    let t = 0;
    while (t < 10) {
      const next = t + 1 / 60;
      n += workStrikesBetween(t, next, 0.4);
      t = next;
    }
    expect(n).toBe(workStrikesBetween(0, t, 0.4));
    expect(n).toBeGreaterThanOrEqual(11);
    expect(n).toBeLessThanOrEqual(12);
    expect(workStrikesBetween(3, 3, 0)).toBe(0);
  });

  it('cada tarea con su golpe', () => {
    expect(workKindOf('dig')).toBe('dig');
    expect(workKindOf('reinforce')).toBe('hammer');
    expect(workKindOf('buildTrap')).toBe('hammer');
    expect(workKindOf('repairTrap')).toBe('hammer');
    expect(workKindOf('claim')).toBe('claim');
    expect(workKindOf('rescue')).toBeNull();
    expect(workKindOf('bury')).toBeNull();
  });

  it('en un muro da en la cara que mira al Imp; en el suelo, cerca del centro', () => {
    // Muro en el tile (5, 5) de un mapa de 10 de ancho; el Imp a su izquierda.
    const wall = workHitPoint('dig', 4.6, 5.3, 55, 10);
    expect(wall.x).toBeCloseTo(5);
    expect(wall.z).toBeCloseTo(5.3);
    expect(wall.y).toBeGreaterThan(0.3);
    const below = workHitPoint('reinforce', 5.5, 6.7, 55, 10);
    expect(below.z).toBeCloseTo(6);
    const floor = workHitPoint('claim', 5.5, 5.5, 55, 10);
    expect([floor.x, floor.z]).toEqual([5.5, 5.5]);
    expect(floor.y).toBeLessThan(0.2);
  });

  it('chispas y roca al picar, polvo al martillar, color del dueño al reclamar; suena solo si se oye', () => {
    const cue = (kind: WorkCue['kind'], audible = true): WorkCue => ({
      kind,
      x: 1,
      y: 0.4,
      z: 2,
      color: [0.2, 0.4, 0.8],
      audible,
    });
    const dig = workCueEffects(cue('dig'));
    expect(dig.filter((e) => e.type === 'burst')).toHaveLength(2);
    expect(dig).toContainEqual({ type: 'sound', sound: 'pick', volume: 0.3 });
    expect(workCueEffects(cue('hammer'))).toContainEqual({
      type: 'sound',
      sound: 'hammer',
      volume: 0.3,
    });
    expect(workCueEffects(cue('dig', false)).some((e) => e.type === 'sound')).toBe(false);
    const claim = workCueEffects(cue('claim'));
    expect(claim.some((e) => e.type === 'burst' && e.color[2] === 0.8)).toBe(true);
    for (const e of [...dig, ...claim])
      if (e.type === 'burst') expect([e.x, e.y, e.z]).toEqual([1, 0.4, 2]);
    expect(SOUND_RECIPES['pick'].length).toBeGreaterThan(0);
    expect(SOUND_RECIPES['hammer'].length).toBeGreaterThan(0);
  });
});

describe('saco de oro', () => {
  it('se balancea más andando que quieto, sin pasarse', () => {
    let walk = 0;
    let still = 0;
    for (let t = 0; t < 5; t += 0.01) {
      const w = sackSwing(t, 0.3, true, 14);
      const s = sackSwing(t, 0.3, false, 14);
      walk = Math.max(walk, Math.abs(w.x), Math.abs(w.z));
      still = Math.max(still, Math.abs(s.x), Math.abs(s.z));
    }
    expect(walk).toBeGreaterThan(0.15);
    expect(walk).toBeLessThan(0.5);
    expect(still).toBeLessThan(0.08);
  });

  it('crece con el oro que lleva', () => {
    expect(sackScale(0, 100)).toBeCloseTo(0.65);
    expect(sackScale(100, 100)).toBeCloseTo(1.1);
    expect(sackScale(50, 100)).toBeGreaterThan(sackScale(10, 100));
    expect(sackScale(500, 100)).toBeCloseTo(1.1);
    expect(sackScale(5, 0)).toBeCloseTo(1.1);
  });
});
