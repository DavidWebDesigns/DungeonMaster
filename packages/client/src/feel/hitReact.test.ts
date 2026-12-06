import { describe, expect, it } from 'vitest';
import { activityPose, limbPose } from './anim';
import {
  HIT_REACT_SECONDS,
  HitBoard,
  addHitReact,
  hitEnvelope,
  hitReactPose,
  relativeHitAngle,
} from './hitReact';
import { fullPose } from './poseBlend';

describe('reacción al golpe', () => {
  it('sube de golpe, baja suave y acaba en nada', () => {
    expect(hitEnvelope(-0.1)).toBe(0);
    expect(hitEnvelope(0)).toBe(0);
    expect(hitEnvelope(0.05)).toBeCloseTo(1);
    expect(hitEnvelope(0.2)).toBeGreaterThan(0);
    expect(hitEnvelope(0.2)).toBeLessThan(1);
    expect(hitEnvelope(HIT_REACT_SECONDS)).toBe(0);
    for (let t = 0.05; t < HIT_REACT_SECONDS; t += 0.01)
      expect(hitEnvelope(t + 0.01)).toBeLessThanOrEqual(hitEnvelope(t) + 1e-9);
  });

  it('de frente se echa atrás; por la espalda, adelante; por un lado, se ladea al otro', () => {
    const front = hitReactPose(0.05, 0);
    expect(front.lean).toBeLessThan(-0.2);
    expect(Math.abs(front.roll)).toBeLessThan(1e-9);
    expect(hitReactPose(0.05, Math.PI).lean).toBeGreaterThan(0.2);
    expect(hitReactPose(0.05, Math.PI / 2).roll).toBeGreaterThan(0.2);
    expect(hitReactPose(0.05, -Math.PI / 2).roll).toBeLessThan(-0.2);
    // Se encoge, retrocede y sube los brazos (x negativo: hacia delante).
    expect(front.sy).toBeLessThan(1);
    expect(front.push).toBeGreaterThan(0);
    expect(front.armL[0]).toBeLessThan(-0.5);
    expect(front.armR[0]).toBeLessThan(-0.5);
  });

  it('se suma a la postura que lleve y, acabada, la deja como estaba', () => {
    const base = fullPose(activityPose(1, 0, 'walk'), limbPose(1, 0, 'walk'));
    const mid = addHitReact(base, hitReactPose(0.05, 0));
    expect(mid.lean).toBeLessThan(base.lean);
    expect(mid.limbs.legL).toEqual(base.limbs.legL);
    const after = addHitReact(base, hitReactPose(HIT_REACT_SECONDS + 0.1, 0));
    for (const k of ['lean', 'roll', 'sy'] as const) expect(after[k]).toBeCloseTo(base[k], 9);
    for (const j of ['head', 'armL', 'armR'] as const)
      after.limbs[j].forEach((v, i) => expect(v).toBeCloseTo(base.limbs[j][i]!, 9));
  });

  it('ángulo del golpe respecto a donde mira', () => {
    // Mirando a +z (heading 0): el atacante en +z está delante y en +x, a su derecha.
    expect(relativeHitAngle(0, 0, 1)).toBeCloseTo(0);
    expect(relativeHitAngle(0, 1, 0)).toBeCloseTo(Math.PI / 2);
    expect(relativeHitAngle(0, -1, 0)).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(relativeHitAngle(0, 0, -1))).toBeCloseTo(Math.PI);
    // Mirando a +x (heading π/2): el atacante en +x está delante.
    expect(relativeHitAngle(Math.PI / 2, 1, 0)).toBeCloseTo(0);
    expect(relativeHitAngle(0, 0, 0)).toBe(0);
  });

  it('cada golpe dura su reacción y uno nuevo la reinicia', () => {
    const b = new HitBoard();
    expect(b.get(1, 0)).toBeNull();
    b.hit(1, 1, { x: 2, y: 3 });
    expect(b.get(1, 1.1)).toEqual({ age: expect.closeTo(0.1) as number, from: { x: 2, y: 3 } });
    b.hit(1, 1.2, null);
    expect(b.get(1, 1.3)?.age).toBeCloseTo(0.1);
    expect(b.get(1, 1.2 + HIT_REACT_SECONDS + 1e-6)).toBeNull();
    b.hit(2, 0, null);
    b.forget(2);
    expect(b.get(2, 0.1)).toBeNull();
  });
});
