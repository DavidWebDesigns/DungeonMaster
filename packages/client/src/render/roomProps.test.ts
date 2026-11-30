import { describe, expect, it } from 'vitest';
import { roomLook } from './roomProps';

describe('roomLook: la sala cambia de tamaño y forma con el nivel', () => {
  it('el nivel 1 es el aspecto de siempre', () => {
    expect(roomLook(1)).toEqual({ level: 1, tier: 1, girth: 1, height: 1 });
  });

  it('no hay torre ni piezas encima a ningún nivel: solo crecen los accesorios', () => {
    for (let lv = 1; lv <= 10; lv++)
      expect(Object.keys(roomLook(lv)).sort()).toEqual(['girth', 'height', 'level', 'tier']);
  });

  it('crece de forma continua con el nivel (accesorios más gruesos y más altos)', () => {
    let prev = roomLook(1);
    for (let lv = 2; lv <= 10; lv++) {
      const l = roomLook(lv);
      expect(l.girth).toBeGreaterThan(prev.girth);
      expect(l.height).toBeGreaterThan(prev.height);
      prev = l;
    }
    expect(roomLook(10).height).toBeCloseTo(1.35, 5);
    expect(roomLook(10).girth).toBeCloseTo(1.2, 5);
  });

  it('los tramos: 1 hasta el nivel 3, 2 desde el 4, 3 desde el 7 y 4 en el 10', () => {
    expect([1, 3, 4, 6, 7, 9, 10].map((lv) => roomLook(lv).tier)).toEqual([1, 1, 2, 2, 3, 3, 4]);
  });

  it('los tramos siguen al nivel máximo de la sala, y los valores raros se acotan', () => {
    expect(roomLook(5, 5).tier).toBe(4);
    expect(roomLook(0).level).toBe(1);
    expect(roomLook(99).level).toBe(10);
  });
});
