import { describe, expect, it } from 'vitest';
import { loadGameData } from '../data/loadGameData';
import { activityPose, limbPose } from './anim';
import {
  CREATURE_GESTURES,
  GESTURE_SECONDS,
  GESTURE_SLOT_SECONDS,
  gestureAt,
  gestureEnvelope,
  gesturesOf,
  withGesture,
  type Gesture,
} from './idleGestures';
import { fullPose } from './poseBlend';

const rest = (t: number) => fullPose(activityPose(t, 0, 'idle'), limbPose(t, 0, 'idle'));

describe('gestos de reposo', () => {
  it('cada criatura (salvo el Imp) tiene 2 o 3 gestos propios', () => {
    const data = loadGameData();
    for (const c of data.creatures.filter((k) => k.id !== 'imp')) {
      expect(CREATURE_GESTURES[c.id], c.id).toBeDefined();
      expect(gesturesOf(c.id).length).toBeGreaterThanOrEqual(2);
      expect(gesturesOf(c.id).length).toBeLessThanOrEqual(3);
    }
    expect(gesturesOf('noExiste').length).toBeGreaterThan(0);
  });

  it('cada gesto cabe en su hueco y entra y sale suave', () => {
    for (const d of Object.values(GESTURE_SECONDS)) expect(d).toBeLessThan(GESTURE_SLOT_SECONDS);
    expect(gestureEnvelope(0)).toBe(0);
    expect(gestureEnvelope(1)).toBe(0);
    expect(gestureEnvelope(0.5)).toBe(1);
  });

  it('cada pocos segundos, y cada criatura con su calendario', () => {
    for (const id of [1, 2, 37]) {
      let started = 0;
      let was = false;
      for (let t = 0; t < 140; t += 0.05) {
        const on = gestureAt('troll', id, t) !== null;
        if (on && !was) started++;
        was = on;
      }
      // 20 huecos de 7 s, el 70 % con gesto: entre 8 y 19.
      expect(started, `id ${id}`).toBeGreaterThanOrEqual(8);
      expect(started, `id ${id}`).toBeLessThanOrEqual(19);
    }
    const a = [];
    const b = [];
    for (let t = 0; t < 30; t += 0.5) {
      a.push(gestureAt('troll', 1, t)?.gesture ?? '');
      b.push(gestureAt('troll', 2, t)?.gesture ?? '');
    }
    expect(a).not.toEqual(b);
    // Siempre el mismo para el mismo id e instante.
    expect(gestureAt('troll', 5, 12.3)).toEqual(gestureAt('troll', 5, 12.3));
  });

  it('solo hace los gestos de su criatura', () => {
    const seen = new Set<Gesture>();
    for (let t = 0; t < 400; t += 0.25) {
      const g = gestureAt('witch', 3, t);
      if (g) seen.add(g.gesture);
    }
    for (const g of seen) expect(gesturesOf('witch')).toContain(g);
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('sin saltos de un fotograma a otro y con las articulaciones en lo posible', () => {
    for (const type of Object.keys(CREATURE_GESTURES)) {
      let prev = withGesture(rest(0), type, 4, 0);
      let maxAngle = 0;
      let maxStep = 0;
      let minSy = 1;
      let maxSy = 1;
      for (let t = 1 / 60; t < 40; t += 1 / 60) {
        const p = withGesture(rest(t), type, 4, t);
        for (const j of ['head', 'armL', 'armR', 'legL', 'legR'] as const)
          for (let i = 0; i < 3; i++) {
            maxAngle = Math.max(maxAngle, Math.abs(p.limbs[j][i]!));
            maxStep = Math.max(maxStep, Math.abs(p.limbs[j][i]! - prev.limbs[j][i]!));
          }
        minSy = Math.min(minSy, p.sy);
        maxSy = Math.max(maxSy, p.sy);
        prev = p;
      }
      expect(maxAngle, type).toBeLessThanOrEqual(3.2);
      // Lo que tiembla (rascar, reír) va rápido, pero nunca de golpe.
      expect(maxStep, type).toBeLessThan(0.45);
      expect(minSy, type).toBeGreaterThan(0.85);
      expect(maxSy, type).toBeLessThan(1.15);
    }
  });
});
