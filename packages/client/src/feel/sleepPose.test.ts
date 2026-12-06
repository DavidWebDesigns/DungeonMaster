import { describe, expect, it } from 'vitest';
import { SOUND_RECIPES } from './sounds';
import { SNORE_PERIOD, lyingHeading, lyingLift, lyingPose, snoresBetween } from './sleepPose';

describe('dormir tumbada en la cama', () => {
  it('boca arriba, con la cabeza hacia la cabecera', () => {
    const p = lyingPose(0, 0, 0);
    expect(p.lean).toBeCloseTo(-Math.PI / 2);
    // Tumbada hacia atrás la cabeza queda a la espalda: mira al contrario de la cabecera.
    for (const head of [0, Math.PI / 2, -1])
      expect(Math.cos(lyingHeading(head) - head)).toBeCloseTo(-1);
  });

  it('respira despacio y sin saltos, con las articulaciones en lo posible', () => {
    let prev = lyingPose(0, 1, 0);
    for (let t = 0.02; t < 60; t += 0.02) {
      const p = lyingPose(t, 1, 0);
      expect(Math.abs(p.sx - prev.sx)).toBeLessThan(0.01);
      expect(Math.abs(p.limbs.head[1] - prev.limbs.head[1])).toBeLessThan(0.05);
      for (const turn of Object.values(p.limbs))
        for (const a of turn) expect(Math.abs(a)).toBeLessThan(1);
      prev = p;
    }
  });

  it('queda encima de la cama: el lomo justo sobre el colchón', () => {
    // De pie su centro está a 1; tumbada, a la altura de la cama más su radio.
    const lift = lyingLift(0.4, 0.3, 1, 2);
    expect(1 + lift * 2).toBeCloseTo(0.7);
    expect(lyingPose(0, 0, lift).lift).toBe(lift);
  });

  it('ronca una vez por periodo, troceado en fotogramas igual que de una vez', () => {
    expect(snoresBetween(0, SNORE_PERIOD * 3 - 0.01, 0)).toBe(2);
    let n = 0;
    let t = 0;
    while (t < SNORE_PERIOD * 10) {
      const next = t + 1 / 60;
      n += snoresBetween(t, next, 0.7);
      t = next;
    }
    expect(n).toBe(snoresBetween(0, t, 0.7));
    expect(n).toBeGreaterThanOrEqual(9);
    expect(snoresBetween(5, 5, 0)).toBe(0);
    expect(SOUND_RECIPES['snore'].length).toBeGreaterThan(0);
  });
});
