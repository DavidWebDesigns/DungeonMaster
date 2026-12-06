import { describe, expect, it } from 'vitest';
import { limbPose } from './anim';
import {
  MAX_STRIDE_RATE,
  WalkCycles,
  floorKindOf,
  footPoint,
  footfallsBetween,
  radiansPerTile,
  stepCueEffects,
  type Foot,
} from './footsteps';

/** Anda `tiles` en línea recta (hacia +z) a `speed` tiles/s, a 60 fps; devuelve los pies que pisan y la fase final. */
function walk(cycles: WalkCycles, key: string, speed: number, seconds: number, perTile: number) {
  const feet: Foot[] = [];
  let z = 0;
  let r = cycles.advance(key, 0, 0, 0, perTile, 1 / 60, 0);
  for (let t = 1 / 60; t <= seconds + 1e-9; t += 1 / 60) {
    z += speed / 60;
    r = cycles.advance(key, 0, z, 0, perTile, 1 / 60, t);
    feet.push(...r.feet);
  }
  return { feet, phase: r.phase, z };
}

describe('pisadas', () => {
  it('el pie que pisa es el que está delante en ese momento (con las piernas de limbPose)', () => {
    let w = 0;
    for (const foot of footfallsBetween(0, 4 * Math.PI)) {
      // Busca el instante de la pisada y mira qué pierna va delante (x negativo = delante).
      w = Math.PI / 2 + Math.round((w + 0.01 - Math.PI / 2) / Math.PI) * Math.PI;
      const p = limbPose(0, 0, 'walk', true, 10, w);
      const front: Foot = p.legL[0] < p.legR[0] ? 'L' : 'R';
      expect(front).toBe(foot);
      w += Math.PI;
    }
    expect(footfallsBetween(0, 4 * Math.PI)).toEqual(['L', 'R', 'L', 'R']);
    expect(footfallsBetween(1, 1)).toEqual([]);
    expect(footfallsBetween(2, 1)).toEqual([]);
  });

  it('el paso va con lo andado: a la mitad de velocidad, la mitad de pasos en el mismo tiempo (no patina)', () => {
    const perTile = radiansPerTile(10, 2);
    const fast = walk(new WalkCycles(), 'c:1', 2, 3, perTile);
    const slow = walk(new WalkCycles(), 'c:1', 1, 3, perTile);
    expect(fast.feet.length).toBeGreaterThan(8);
    expect(slow.feet.length).toBeGreaterThanOrEqual(Math.floor(fast.feet.length / 2) - 1);
    expect(slow.feet.length).toBeLessThanOrEqual(Math.ceil(fast.feet.length / 2) + 1);
    // Y por tile andado, los mismos pasos.
    expect(fast.feet.length / fast.z).toBeCloseTo(slow.feet.length / slow.z, 0);
    // A su velocidad normal, el ritmo de siempre (10 rad/s).
    expect(fast.phase).toBeCloseTo(30, 0);
  });

  it('pisa alternando izquierdo y derecho', () => {
    const { feet } = walk(new WalkCycles(), 'c:1', 2, 2, radiansPerTile(10, 2));
    for (let i = 1; i < feet.length; i++) expect(feet[i]).not.toBe(feet[i - 1]);
  });

  it('con la partida muy rápida el ritmo tiene un tope', () => {
    const { phase } = walk(new WalkCycles(), 'c:1', 8, 1, radiansPerTile(10, 2));
    expect(phase).toBeLessThanOrEqual(MAX_STRIDE_RATE * 1.02);
  });

  it('al girar en el sitio da pasitos; quieta y mirando igual, no', () => {
    const c = new WalkCycles();
    c.advance('c:1', 0, 0, 0, 5, 1 / 60, 0);
    let feet = 0;
    let stepping = false;
    for (let i = 1; i <= 30; i++) {
      const r = c.advance('c:1', 0, 0, (i / 30) * Math.PI, 5, 1 / 60, i / 60);
      feet += r.feet.length;
      stepping ||= r.stepping;
    }
    expect(stepping).toBe(true);
    expect(feet).toBeGreaterThanOrEqual(2);
    const still = new WalkCycles();
    let moved = false;
    for (let i = 0; i <= 60; i++)
      moved ||= still.advance('c:2', 3, 3, 1, 5, 1 / 60, i / 60).stepping;
    expect(moved).toBe(false);
  });

  it('un salto grande (la mano la suelta lejos) no cuenta como andar', () => {
    const c = new WalkCycles();
    c.advance('c:1', 0, 0, 0, 5, 1 / 60, 0);
    const r = c.advance('c:1', 6, 4, 0, 5, 1 / 60, 1 / 60);
    expect(r.feet).toEqual([]);
    expect(r.stepping).toBe(false);
  });

  it('al pararse acaba con los dos pies juntos, sin saltar', () => {
    const c = new WalkCycles();
    const perTile = radiansPerTile(10, 2);
    walk(c, 'c:1', 2, 1.13, perTile);
    let last = c.advance('c:1', 0, 2.26, 0, perTile, 1 / 60, 1.15).phase;
    for (let t = 1.2; t < 3; t += 1 / 60) {
      const p = c.advance('c:1', 0, 2.26, 0, perTile, 1 / 60, t).phase;
      expect(Math.abs(p - last)).toBeLessThan(0.3);
      last = p;
    }
    const legs = limbPose(0, 0, 'walk', true, 10, last);
    expect(Math.abs(legs.legL[0])).toBeLessThan(0.05);
  });

  it('cada suelo suena y levanta lo suyo; las ajenas no suenan', () => {
    expect(floorKindOf('claimedFloor')).toBe('stone');
    expect(floorKindOf('neutralFloor')).toBe('dirt');
    expect(floorKindOf('water')).toBe('water');
    expect(floorKindOf('lava')).toBe('lava');
    const cue = { x: 1, z: 2, size: 0.25, audible: true, loud: false };
    const sounds = (floor: 'dirt' | 'stone' | 'water' | 'lava', audible = true) =>
      stepCueEffects({ ...cue, floor, audible }).flatMap((e) =>
        e.type === 'sound' ? [e.sound] : [],
      );
    expect(sounds('dirt')).toEqual(['step']);
    expect(sounds('stone')).toEqual(['stepStone']);
    expect(sounds('water')).toEqual(['splash']);
    expect(sounds('dirt', false)).toEqual([]);
    const dust = (size: number) =>
      stepCueEffects({ ...cue, floor: 'dirt', size }).find((e) => e.type === 'burst');
    // Las grandes levantan más polvo.
    expect(dust(0.6)!.type === 'burst' && dust(0.6)!.size).toBeGreaterThan(
      (dust(0.12)!.type === 'burst' && dust(0.12)!.size) as number,
    );
    // La poseída se oye más.
    const vol = (loud: boolean) =>
      stepCueEffects({ ...cue, floor: 'dirt', loud }).find((e) => e.type === 'sound');
    expect(vol(true)!.type === 'sound' && vol(true)!.volume).toBeGreaterThan(
      (vol(false)!.type === 'sound' && vol(false)!.volume) as number,
    );
  });

  it('el pie se apoya a su lado de la cadera y por delante, girando con ella', () => {
    // Mirando a +z (heading 0): el izquierdo a −x, el derecho a +x, los dos algo por delante.
    const l = footPoint(0, 0, 0, 'L', 0.1, 0.05);
    const r = footPoint(0, 0, 0, 'R', 0.1, 0.05);
    expect(l.x).toBeCloseTo(-0.1);
    expect(r.x).toBeCloseTo(0.1);
    expect(l.z).toBeCloseTo(0.05);
    // Mirando a +x (heading π/2): delante es +x y el izquierdo queda a +z.
    const l2 = footPoint(0, 0, Math.PI / 2, 'L', 0.1, 0.05);
    expect(l2.x).toBeCloseTo(0.05);
    expect(l2.z).toBeCloseTo(0.1);
  });
});
