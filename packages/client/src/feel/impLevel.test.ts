import { describe, expect, it } from 'vitest';
import { WORK_STROKE_SPEED, limbPose } from './anim';
import {
  MAX_STROKE_RATE,
  WorkStrokes,
  goldenStrikes,
  impLevelScale,
  impStrikeVigor,
  strikesBetween,
  veteranRings,
} from './impLevel';
import { workCueEffects, type WorkCue } from './impWork';

/** Golpes en `seconds` a 60 fps trabajando a `rate`. */
function strikes(rate: number, seconds: number): number {
  const w = new WorkStrokes();
  let n = 0;
  for (let i = 0; i < seconds * 60; i++) n += w.advance(1, rate, 1 / 60).strikes;
  return n;
}

describe('nivel del Imp a la vista', () => {
  it('a ritmo normal, el golpe de siempre; con más ritmo, más golpes en el mismo tiempo', () => {
    const normal = strikes(1, 10);
    expect(normal).toBeCloseTo((10 * WORK_STROKE_SPEED) / (2 * Math.PI), -0.5);
    // Nivel 15: un 70 % más rápido (workPerLevel 0,05).
    const master = strikes(1.7, 10);
    expect(master / normal).toBeGreaterThan(1.6);
    expect(master / normal).toBeLessThan(1.8);
  });

  it('el ritmo tiene un tope y nunca va hacia atrás', () => {
    expect(strikes(10, 10)).toBe(strikes(MAX_STROKE_RATE, 10));
    const w = new WorkStrokes();
    const a = w.advance(1, 1, 0.1).phase;
    expect(w.advance(1, -3, 0.1).phase).toBe(a);
  });

  it('el pico baja de lleno justo en el golpe que cuenta', () => {
    // La fase del golpe es la `k` de limbPose: el brazo derecho más abajo (x más alto) en π/2.
    const at = (k: number) => limbPose(0, 0, 'work', false, 14, undefined, k).armR[0];
    expect(at(Math.PI / 2)).toBeGreaterThan(at(Math.PI / 2 - 0.4));
    expect(at(Math.PI / 2)).toBeGreaterThan(at(Math.PI / 2 + 0.4) - 1e-9);
    expect(strikesBetween(0, Math.PI / 2)).toBe(1);
    expect(strikesBetween(Math.PI / 2, Math.PI)).toBe(0);
    expect(strikesBetween(1, 1)).toBe(0);
  });

  it('cada Imp lleva su golpe y al olvidarlo empieza de nuevo', () => {
    const w = new WorkStrokes();
    w.advance(1, 1, 0.5);
    expect(w.advance(2, 1, 0.1, 3).phase).toBeCloseTo(3 + WORK_STROKE_SPEED * 0.1);
    w.forget(1);
    expect(w.advance(1, 1, 0, 0).phase).toBe(0);
  });

  it('aros de veterano en los niveles 5, 10 y 15', () => {
    expect([1, 4, 5, 9, 10, 14, 15].map(veteranRings)).toEqual([0, 0, 1, 1, 2, 2, 3]);
  });

  it('crece un poco con el nivel, sin pasarse', () => {
    expect(impLevelScale(1)).toBe(1);
    expect(impLevelScale(15)).toBeCloseTo(1.168);
    expect(impLevelScale(99)).toBe(impLevelScale(15));
    expect(impLevelScale(8)).toBeGreaterThan(impLevelScale(7));
  });

  it('sus golpes saltan más y suenan más fuerte; el maestro suelta oro', () => {
    const cue = (level: number, golden = false): WorkCue => ({
      kind: 'dig',
      x: 0,
      y: 0,
      z: 0,
      color: [1, 0, 0],
      audible: true,
      vigor: impStrikeVigor(level),
      golden,
    });
    const count = (c: WorkCue) =>
      workCueEffects(c).reduce((n, e) => n + (e.type === 'burst' ? e.count : 0), 0);
    const vol = (c: WorkCue) =>
      workCueEffects(c).find((e) => e.type === 'sound')!.type === 'sound'
        ? (workCueEffects(c).find((e) => e.type === 'sound') as { volume: number }).volume
        : 0;
    expect(count(cue(10))).toBeGreaterThan(count(cue(1)));
    expect(vol(cue(10))).toBeGreaterThan(vol(cue(1)));
    expect(vol(cue(15))).toBeLessThanOrEqual(0.45);
    expect(goldenStrikes(15, 15)).toBe(true);
    expect(goldenStrikes(14, 15)).toBe(false);
    const gold = workCueEffects(cue(15, true)).filter((e) => e.type === 'burst');
    expect(gold.length).toBe(workCueEffects(cue(15)).filter((e) => e.type === 'burst').length + 1);
  });
});
