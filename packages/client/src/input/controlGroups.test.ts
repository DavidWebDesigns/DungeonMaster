import { describe, expect, it } from 'vitest';
import {
  ControlGroups,
  DOUBLE_TAP_SECONDS,
  centroid,
  isGroupSlot,
  slotOfCode,
} from './controlGroups';

describe('grupos guardados', () => {
  it('las teclas 1 a 5 son huecos; con Mayús se leen por su código', () => {
    expect(isGroupSlot('3')).toBe(true);
    expect(isGroupSlot('6')).toBe(false);
    expect(slotOfCode('Digit2')).toBe('2');
    expect(slotOfCode('Digit7')).toBeNull();
    expect(slotOfCode('KeyA')).toBeNull();
  });

  it('se guarda, se recupera sin las que ya no están y se olvida si queda vacío', () => {
    const g = new ControlGroups();
    g.save('1', [5, 2, 9]);
    expect(g.get('1')).toEqual([2, 5, 9]);
    const r = g.recall('1', 10, (id) => id !== 5);
    expect(r).toEqual({ ids: [2, 9], center: false });
    expect(g.get('1')).toEqual([2, 9]);
    expect(g.recall('1', 20, () => false)).toBeNull();
    expect(g.get('1')).toEqual([]);
    expect(g.recall('2', 30, () => true)).toBeNull();
  });

  it('dos pulsaciones seguidas del mismo hueco centran la cámara; separadas, no', () => {
    const g = new ControlGroups();
    g.save('2', [1]);
    g.save('3', [2]);
    const all = () => true;
    expect(g.recall('2', 10, all)?.center).toBe(false);
    expect(g.recall('2', 10 + DOUBLE_TAP_SECONDS / 2, all)?.center).toBe(true);
    // Tras centrar, la siguiente vuelve a ser la primera.
    expect(g.recall('2', 10.3, all)?.center).toBe(false);
    expect(g.recall('3', 10.4, all)?.center).toBe(false);
    expect(g.recall('2', 12, all)?.center).toBe(false);
  });

  it('el punto medio de un grupo', () => {
    expect(centroid([])).toBeNull();
    expect(
      centroid([
        { x: 2, y: 4 },
        { x: 4, y: 8 },
      ]),
    ).toEqual({ x: 3, y: 6 });
  });
});
