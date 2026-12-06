import { describe, expect, it } from 'vitest';
import { limbPose } from './anim';
import {
  DUMMY_SETTLE_SECONDS,
  SPAR_PERIOD,
  dummyWobble,
  sparAge,
  sparImpactBetween,
  sparPairs,
  tiltToward,
  trainPunchesBetween,
} from './training';

describe('entrenar contra el muñeco', () => {
  it('cada puñetazo cae cuando un brazo llega al final', () => {
    const phase = 0.7;
    let t = 0;
    for (let found = 0; found < 2; found++) {
      while (trainPunchesBetween(t, t + 0.001, phase) === 0) t += 0.001;
      const p = limbPose(t + 0.001, phase, 'train');
      // Uno de los dos brazos, del todo hacia delante (−1,6).
      expect(Math.min(p.armL[0], p.armR[0])).toBeLessThan(-1.55);
      t += 0.01;
    }
  });

  it('dos puñetazos por vuelta, igual troceado en fotogramas', () => {
    let n = 0;
    let t = 0;
    while (t < 10) {
      const next = t + 1 / 60;
      n += trainPunchesBetween(t, next, 0.2);
      t = next;
    }
    expect(n).toBe(trainPunchesBetween(0, t, 0.2));
    expect(n).toBeGreaterThanOrEqual(18);
    expect(n).toBeLessThanOrEqual(20);
  });

  it('el muñeco salta hacia atrás, oscila cada vez menos y se queda quieto', () => {
    expect(dummyWobble(-0.1)).toBe(0);
    expect(dummyWobble(0.1)).toBeGreaterThan(0.1);
    let peakLate = 0;
    for (let t = 0.8; t < DUMMY_SETTLE_SECONDS; t += 0.01)
      peakLate = Math.max(peakLate, Math.abs(dummyWobble(t)));
    expect(peakLate).toBeLessThan(0.05);
    expect(dummyWobble(DUMMY_SETTLE_SECONDS)).toBe(0);
    expect(Math.abs(dummyWobble(DUMMY_SETTLE_SECONDS - 0.01))).toBeLessThan(0.002);
  });

  it('se inclina hacia donde lo empujan, gire como gire', () => {
    // Sin girar, empujado hacia +z: hacia su delante.
    expect(tiltToward(0.3, 0, 0, 1)).toEqual({ x: 0.3, z: -0 });
    // Empujado hacia +x (su derecha): z negativo.
    expect(tiltToward(0.3, 0, 1, 0).z).toBeCloseTo(-0.3);
    // Girado media vuelta, el mismo empujón hacia +z le llega por detrás.
    expect(tiltToward(0.3, Math.PI, 0, 1).x).toBeCloseTo(-0.3);
    expect(tiltToward(0.3, 0, 0, 0)).toEqual({ x: 0, z: 0 });
  });
});

describe('Foso de combate por parejas', () => {
  it('de dos en dos por id; la que sobra, sola', () => {
    const p = sparPairs([9, 2, 5, 4, 7]);
    expect(p.get(2)).toBe(4);
    expect(p.get(4)).toBe(2);
    expect(p.get(5)).toBe(7);
    expect(p.get(7)).toBe(5);
    expect(p.has(9)).toBe(false);
  });

  it('golpean por turnos: el compañero empieza medio periodo después', () => {
    expect(sparAge(0, 2, 4)).toBeCloseTo(0);
    expect(sparAge(0, 4, 2)).toBeCloseTo(SPAR_PERIOD / 2);
    expect(sparAge(SPAR_PERIOD * 3 + 0.2, 2, 4)).toBeCloseTo(0.2);
  });

  it('un impacto por periodo y por criatura, igual troceado en fotogramas', () => {
    let a = 0;
    let b = 0;
    let t = 0;
    while (t < SPAR_PERIOD * 6) {
      const next = t + 1 / 60;
      if (sparImpactBetween(t, next, 2, 4, 0.3)) a++;
      if (sparImpactBetween(t, next, 4, 2, 0.3)) b++;
      t = next;
    }
    expect(a).toBe(6);
    expect(b).toBe(6);
    expect(sparImpactBetween(1, 1, 2, 4, 0.3)).toBe(false);
  });
});
