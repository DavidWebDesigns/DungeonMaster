import { describe, expect, it } from 'vitest';
import { loadGameData } from '../data/loadGameData';
import {
  EAT_STYLED_TYPES,
  EatClock,
  eatBeats,
  eatCueEffects,
  eatFrame,
  eatGrabAt,
  eatRaiseAt,
  eatStyleOf,
  type EatStyle,
} from './eatAnim';

const STYLES: EatStyle[] = ['glutton', 'beast', 'dainty', 'normal'];

describe('escena de comer', () => {
  it('cada criatura que come tiene su estilo', () => {
    const data = loadGameData();
    for (const c of data.creatures.filter((k) => k.needs.eats))
      expect(EAT_STYLED_TYPES, c.id).toContain(c.id);
    expect(eatStyleOf('troll')).toBe('glutton');
    expect(eatStyleOf('salamander')).toBe('beast');
    expect(eatStyleOf('witch')).toBe('dainty');
    expect(eatStyleOf('noExiste')).toBe('normal');
  });

  it.each(STYLES)('%s: empieza y acaba en reposo, sin bocado', (s) => {
    const rest = eatFrame(s, 0).pose;
    expect(eatFrame(s, 3).pose).toEqual(rest);
    expect(eatFrame(s, 5).food.at).toBe('none');
    expect(eatFrame(s, 0.1).food.at).toBe('none');
  });

  it.each(STYLES)('%s: articulaciones dentro de lo posible', (s) => {
    for (let t = 0; t <= 3; t += 0.01) {
      const p = eatFrame(s, t).pose;
      for (const turn of Object.values(p.limbs))
        for (const a of turn) {
          expect(Number.isFinite(a)).toBe(true);
          expect(Math.abs(a)).toBeLessThanOrEqual(3.2);
        }
      expect(p.sy).toBeGreaterThan(0.8);
      expect(p.sy).toBeLessThan(1.15);
    }
  });

  it.each(STYLES)('%s: el bocado encoge con cada mordisco y se acaba al tragar', (s) => {
    const sizes: number[] = [];
    for (let t = 0.5; t < 2.5; t += 0.05) {
      const f = eatFrame(s, t).food;
      if (f.at !== 'none') sizes.push(f.scale);
    }
    expect(sizes[0]).toBe(1);
    for (let k = 1; k < sizes.length; k++) expect(sizes[k]!).toBeLessThanOrEqual(sizes[k - 1]!);
    expect(Math.min(...sizes)).toBeLessThan(0.5);
    expect(eatFrame(s, 2.6).food.scale).toBe(0);
  });

  it('la fiera lo lleva en la boca y las demás en la mano', () => {
    expect(eatFrame('beast', 1).food.at).toBe('mouth');
    expect(eatFrame('normal', 1).food.at).toBe('hand');
  });

  it('se adapta a la duración de la comida', () => {
    expect(eatFrame('normal', 2, 6)).toEqual(eatFrame('normal', 1, 3));
  });

  it('marca cuándo lo atrapa, cada mordisco, el trago y el eructo', () => {
    const all = eatBeats('normal', 0, 3);
    expect(all.filter((b) => b === 'bite')).toHaveLength(5);
    expect(all[0]).toBe('grab');
    expect(all).toContain('swallow');
    expect(all[all.length - 1]).toBe('burp');
    expect(eatBeats('glutton', 0, 3).filter((b) => b === 'bite')).toHaveLength(2);
    // Troceado en fotogramas da lo mismo que de una vez.
    const pieces: string[] = [];
    for (let t = 0; t < 3; t += 0.1) pieces.push(...eatBeats('normal', t, t + 0.1));
    expect(pieces).toEqual(all);
  });
});

describe('bocado y efectos', () => {
  it('lo atrapa antes de subirlo a la boca, y antes de acabar', () => {
    expect(eatGrabAt(3)).toBeGreaterThan(0);
    expect(eatRaiseAt(3)).toBeGreaterThan(eatGrabAt(3));
    expect(eatRaiseAt(3)).toBeLessThan(3);
    expect(eatGrabAt(6)).toBeCloseTo(eatGrabAt(3) * 2);
  });

  it('plumas y chillido solo con el cerdito alado; migas y sonido en cada mordisco', () => {
    const at = { x: 1, y: 0.5, z: 2 };
    const grabPig = eatCueEffects({ beat: 'grab', meal: 'piglet', ...at });
    expect(grabPig.some((e) => e.type === 'burst')).toBe(true);
    expect(grabPig).toContainEqual({ type: 'sound', sound: 'squeal', volume: 0.6 });
    expect(
      eatCueEffects({ beat: 'grab', meal: 'food', ...at }).some((e) => e.type === 'burst'),
    ).toBe(false);
    for (const beat of ['bite', 'swallow', 'burp'] as const) {
      const fx = eatCueEffects({ beat, meal: 'piglet', ...at });
      expect(
        fx.some((e) => e.type === 'sound'),
        beat,
      ).toBe(true);
      for (const e of fx) if (e.type === 'burst') expect([e.x, e.y, e.z]).toEqual([1, 0.5, 2]);
    }
  });
});

describe('reloj de comidas', () => {
  it('cuenta desde que la ve comiendo y olvida al dejar de comer', () => {
    const c = new EatClock();
    expect(c.track(1, false, 0)).toBeNull();
    expect(c.track(1, true, 1)).toBe(0);
    expect(c.track(1, true, 2.5)).toBeCloseTo(1.5);
    expect(c.track(1, false, 3)).toBeNull();
    expect(c.track(1, true, 10)).toBe(0);
  });
});
