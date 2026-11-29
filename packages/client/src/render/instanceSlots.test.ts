import { describe, expect, it } from 'vitest';
import { InstanceSlots } from './instanceSlots';

describe('InstanceSlots', () => {
  it('cada tile ocupa un hueco seguido y al quitarlo el último pasa a su sitio', () => {
    const s = new InstanceSlots(10);
    s.set(4, 4, 0, 1, 0.5, [1, 0, 0]);
    s.set(7, 7, 0, 1, 0.5, [0, 1, 0]);
    s.set(2, 2, 0, 1, 0.5, [0, 0, 1]);
    expect(s.count).toBe(3);
    s.remove(4);
    expect(s.count).toBe(2);
    expect(s.has(4)).toBe(false);
    // El tile 2 (el último) pasó al hueco 0 con su posición y su color.
    expect(s.positionOf(2)).toEqual([2.5, 0.5]);
    expect(s.positionOf(7)).toEqual([7.5, 0.5]);
    expect(Array.from(s.colors.slice(0, 3))).toEqual([0, 0, 1]);
    // El hueco libre queda a cero (no se dibuja nada si la GPU llegara a leerlo).
    expect(Array.from(s.matrices.slice(2 * 16, 3 * 16)).every((v) => v === 0)).toBe(true);
  });

  it('poner un tile que ya está lo actualiza sin gastar otro hueco; quitar uno que no está no hace nada', () => {
    const s = new InstanceSlots(4);
    s.set(1, 1, 3, 1, 0.5, [1, 1, 1]);
    s.set(1, 1, 3, 0.1, 0.05, [0.5, 0.5, 0.5]);
    expect(s.count).toBe(1);
    expect(s.matrices[5]).toBeCloseTo(0.1);
    s.remove(3);
    expect(s.count).toBe(1);
    s.remove(1);
    s.remove(1);
    expect(s.count).toBe(0);
  });
});
