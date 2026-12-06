import { describe, expect, it } from 'vitest';
import {
  BOUNCE_SECONDS,
  HangSpring,
  SPIN_SECONDS,
  dropFall,
  fallSeconds,
  slapHop,
  slapSpin,
} from './handSway';

describe('lo que cuelga de la mano', () => {
  it('se queda atrás al acelerar la mano y vuelve a colgar recto', () => {
    const s = new HangSpring();
    for (let i = 0; i < 10; i++) s.step(1 / 60, 40, 0, 1);
    expect(s.angleX).toBeLessThan(-0.05);
    for (let i = 0; i < 600; i++) s.step(1 / 60, 0, 0, 1);
    expect(Math.abs(s.angleX)).toBeLessThan(0.01);
  });

  it('lo pesado oscila más lento que lo ligero', () => {
    const crossings = (weight: number) => {
      const s = new HangSpring();
      for (let i = 0; i < 6; i++) s.step(1 / 60, 60, 0, weight);
      let n = 0;
      let was = Math.sign(s.angleX);
      for (let i = 0; i < 120; i++) {
        s.step(1 / 60, 0, 0, weight);
        const now = Math.sign(s.angleX);
        if (now !== 0 && now !== was) n++;
        if (now !== 0) was = now;
      }
      return n;
    };
    expect(crossings(3)).toBeLessThan(crossings(0));
  });

  it('no da la vuelta por encima de la mano ni con un tirón enorme, ni con un fotograma largo', () => {
    const s = new HangSpring();
    s.step(0.5, 10000, -10000, 0);
    expect(Math.abs(s.angleX)).toBeLessThanOrEqual(1.2);
    expect(Math.abs(s.angleZ)).toBeLessThanOrEqual(1.2);
    s.step(0, 1, 1, 1);
    s.step(NaN, 1, 1, 1);
    expect(Number.isFinite(s.angleX)).toBe(true);
  });
});

describe('caer de la mano', () => {
  it('cae desde la altura de la mano hasta el suelo, sin subir mientras cae', () => {
    const h = 2;
    const tf = fallSeconds(h);
    expect(dropFall(0, h).lift).toBeCloseTo(h);
    let prev = h;
    for (let t = 0; t < tf; t += 0.01) {
      const l = dropFall(t, h).lift;
      expect(l).toBeLessThanOrEqual(prev + 1e-9);
      prev = l;
    }
    expect(dropFall(tf, h).lift).toBeLessThan(0.02);
  });

  it('al llegar se aplasta, rebota una vez y queda como estaba', () => {
    const h = 2;
    const tf = fallSeconds(h);
    const hit = dropFall(tf + 0.001, h);
    expect(hit.sy).toBeLessThan(0.75);
    expect(hit.sx).toBeGreaterThan(1.25);
    let hop = 0;
    for (let t = tf; t < tf + BOUNCE_SECONDS; t += 0.005) hop = Math.max(hop, dropFall(t, h).lift);
    expect(hop).toBeGreaterThan(0.15);
    expect(hop).toBeLessThanOrEqual(0.25);
    const end = dropFall(tf + BOUNCE_SECONDS, h);
    expect(end).toEqual({ lift: 0, sx: 1, sy: 1, travel: 1, done: true });
    // Justo antes de acabar ya casi no se nota (no salta al terminar).
    const near = dropFall(tf + BOUNCE_SECONDS - 0.005, h);
    expect(Math.abs(near.sy - 1)).toBeLessThan(0.02);
    expect(near.lift).toBeLessThan(0.01);
  });

  it('desde el suelo no cae: solo se asienta', () => {
    expect(fallSeconds(0)).toBe(0);
    expect(dropFall(0.01, 0).lift).toBeLessThan(0.01);
  });
});

describe('Imp abofeteado', () => {
  it('da una vuelta entera, rápida al principio, y acaba de cara a donde miraba', () => {
    expect(slapSpin(0)).toBe(0);
    expect(slapSpin(SPIN_SECONDS * 0.3)).toBeGreaterThan(Math.PI);
    expect(slapSpin(SPIN_SECONDS)).toBeCloseTo(Math.PI * 2);
    expect(slapSpin(SPIN_SECONDS - 0.01)).toBeGreaterThan(Math.PI * 2 - 0.01);
    expect(slapHop(0)).toBe(0);
    expect(slapHop(SPIN_SECONDS / 2)).toBeGreaterThan(0.3);
    expect(slapHop(SPIN_SECONDS)).toBe(0);
  });
});
