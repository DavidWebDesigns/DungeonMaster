import { describe, expect, it } from 'vitest';
import {
  HAND_ACTION_SECONDS,
  HAND_BLEND_SECONDS,
  HandAnimator,
  actionPose,
  mixHand,
  modePose,
  swayTilt,
  type HandAction,
  type HandMode,
  type HandPose,
} from './handAnim';

const MODES: HandMode[] = ['idle', 'reach', 'hold', 'point', 'cast', 'refuse'];
const ACTIONS: HandAction[] = ['grab', 'release', 'slap', 'tap', 'spell'];

/** Todas las articulaciones de una postura, en una lista. */
function joints(p: HandPose): number[] {
  const out: number[] = [];
  for (const f of [...p.fingers, p.thumb]) out.push(...f.curl, f.spread);
  out.push(p.pitch, p.roll, p.yaw, p.lift);
  return out;
}

describe('la mano de esqueleto', () => {
  it('ninguna falange se dobla más de lo que se puede, ni hacia atrás más que un poco', () => {
    for (const mode of MODES)
      for (let t = 0; t < 12; t += 0.05) {
        const p = modePose(mode, t);
        for (const f of [...p.fingers, p.thumb])
          for (const c of f.curl) {
            expect(c, mode).toBeLessThanOrEqual(1.7);
            expect(c, mode).toBeGreaterThanOrEqual(-0.35);
          }
      }
    for (const a of ACTIONS)
      for (let t = 0; t <= HAND_ACTION_SECONDS[a]; t += 0.01) {
        const p = actionPose(a, t).pose;
        for (const f of [...p.fingers, p.thumb])
          for (const c of f.curl) {
            expect(c, a).toBeLessThanOrEqual(1.7);
            expect(c, a).toBeGreaterThanOrEqual(-0.35);
          }
      }
  });

  it('cada modo tiene su forma: puño al llevar algo, índice estirado al señalar, garra abierta al ir a coger', () => {
    const hold = modePose('hold', 1);
    for (const f of hold.fingers) expect(f.curl[0]).toBeGreaterThan(1);
    const point = modePose('point', 1);
    expect(point.fingers[0].curl[0]).toBeLessThan(0.2);
    for (const f of point.fingers.slice(1)) expect(f.curl[0]).toBeGreaterThan(1);
    const reach = modePose('reach', 1);
    for (const f of reach.fingers) expect(f.curl[0]).toBeLessThan(0.4);
    expect(reach.fingers[3].spread - reach.fingers[0].spread).toBeGreaterThan(0.3);
  });

  it('la mano quieta es un puntero: el índice estirado y los otros tamborilean de uno en uno', () => {
    let maxIndex = 0;
    let maxMiddle = 0;
    let maxPinky = 0;
    let whenMiddle = 0;
    let whenPinky = 0;
    for (let t = 0; t < 4.5; t += 0.01) {
      const p = modePose('idle', t);
      maxIndex = Math.max(maxIndex, p.fingers[0].curl[0]);
      if (p.fingers[1].curl[0] > maxMiddle) {
        maxMiddle = p.fingers[1].curl[0];
        whenMiddle = t;
      }
      if (p.fingers[3].curl[0] > maxPinky) {
        maxPinky = p.fingers[3].curl[0];
        whenPinky = t;
      }
    }
    expect(maxIndex).toBeLessThan(0.15);
    expect(maxMiddle).toBeGreaterThan(0.85);
    // El meñique va antes que el corazón.
    expect(whenPinky).toBeLessThan(whenMiddle);
  });

  it('las acciones empiezan y acaban sin peso (no saltan) y pesan del todo a mitad', () => {
    for (const a of ACTIONS) {
      expect(actionPose(a, 0).weight, a).toBeCloseTo(0);
      expect(actionPose(a, HAND_ACTION_SECONDS[a]).weight, a).toBeCloseTo(0);
      expect(actionPose(a, HAND_ACTION_SECONDS[a] * 0.5).weight, a).toBeCloseTo(1);
    }
  });

  it('coger cierra el puño y baja; la bofetada barre de un lado al otro', () => {
    const g = actionPose('grab', HAND_ACTION_SECONDS.grab * 0.7).pose;
    expect(g.fingers[1].curl[0]).toBeGreaterThan(1.1);
    expect(actionPose('grab', HAND_ACTION_SECONDS.grab * 0.5).pose.lift).toBeLessThan(-0.25);
    let minYaw = 0;
    let maxYaw = 0;
    for (let t = 0; t < HAND_ACTION_SECONDS.slap; t += 0.005) {
      const y = actionPose('slap', t).pose.yaw;
      minYaw = Math.min(minYaw, y);
      maxYaw = Math.max(maxYaw, y);
    }
    expect(minYaw).toBeLessThan(-0.6);
    expect(maxYaw).toBeGreaterThan(0.7);
  });

  it('sin saltos de un fotograma a otro, ni al cambiar de modo ni con acciones encima', () => {
    const h = new HandAnimator();
    let prev = joints(h.sample(0));
    let maxStep = 0;
    const plan: Array<[number, HandMode | HandAction]> = [
      [0.5, 'reach'],
      [0.9, 'grab'],
      [1.0, 'hold'],
      [2.0, 'release'],
      [2.05, 'idle'],
      [3, 'point'],
      [3.5, 'tap'],
      [4, 'cast'],
      [4.4, 'spell'],
      [5, 'slap'],
      [5.1, 'refuse'],
      [6, 'idle'],
    ];
    let k = 0;
    for (let t = 1 / 60; t < 7; t += 1 / 60) {
      while (k < plan.length && plan[k]![0] <= t) {
        const what = plan[k]![1];
        if ((ACTIONS as string[]).includes(what)) h.play(what as HandAction, t);
        else h.setMode(what as HandMode, t);
        k++;
      }
      const now = joints(h.sample(t));
      for (let i = 0; i < now.length; i++)
        maxStep = Math.max(maxStep, Math.abs(now[i]! - prev[i]!));
      prev = now;
    }
    // La bofetada es lo más rápido: ~1,6 rad en 0,09 s; a 60 fps, como mucho ~0,6 rad por fotograma.
    expect(maxStep).toBeLessThan(0.62);
  });

  it('al cambiar de modo llega a la postura nueva en el tiempo de mezcla', () => {
    const h = new HandAnimator();
    h.sample(0);
    h.setMode('hold', 1);
    h.sample(1);
    const done = h.sample(1 + HAND_BLEND_SECONDS + 0.01);
    expect(done).toEqual(modePose('hold', 1 + HAND_BLEND_SECONDS + 0.01));
  });

  it('mezclar con peso 0 o 1 da cada extremo', () => {
    const a = modePose('idle', 0);
    const b = modePose('hold', 0);
    expect(mixHand(a, b, 0)).toEqual(a);
    expect(mixHand(a, b, 1)).toEqual(b);
  });

  it('arrastrada, se ladea hacia el lado contrario y nunca más de 0,4 rad', () => {
    expect(swayTilt(10, 0).roll).toBeLessThan(0);
    expect(swayTilt(-10, 0).roll).toBeGreaterThan(0);
    expect(Math.abs(swayTilt(1000, -1000).roll)).toBeLessThanOrEqual(0.4);
    expect(Math.abs(swayTilt(1000, -1000).pitch)).toBeLessThanOrEqual(0.4);
    expect(swayTilt(0, 0)).toEqual({ roll: -0, pitch: -0 });
  });
});
