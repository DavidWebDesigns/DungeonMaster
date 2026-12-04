import { describe, expect, it } from 'vitest';
import { animatedKind, brazierSpots, kitVariantFor, MAX_BRAZIERS, roomLook } from './roomProps';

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

describe('braseros de las salas', () => {
  // Sala de 3×3 en un mapa de 10 de ancho: tiles 11-13, 21-23, 31-33.
  const square = [11, 12, 13, 21, 22, 23, 31, 32, 33];

  it('van en las cuatro esquinas, arrimados hacia fuera', () => {
    expect(brazierSpots('lair', square, 10)).toEqual([
      { tile: 11, sx: -1, sz: -1 },
      { tile: 13, sx: 1, sz: -1 },
      { tile: 31, sx: -1, sz: 1 },
      { tile: 33, sx: 1, sz: 1 },
    ]);
  });

  it('no hay más de los permitidos y las salas pequeñas o con luz propia no llevan', () => {
    // Una L con muchas esquinas.
    const many = [0, 1, 2, 3, 10, 13, 20, 23, 30, 31, 32, 33, 40, 50];
    expect(brazierSpots('library', many, 10).length).toBeLessThanOrEqual(MAX_BRAZIERS);
    expect(brazierSpots('lair', [11, 12, 21], 10)).toEqual([]);
    expect(brazierSpots('heart', square, 10)).toEqual([]);
  });
});

describe('kits de muebles de Blender', () => {
  it('las mallas animadas se reconocen por el prefijo de su nombre', () => {
    expect(animatedKind('Flame')).toBe('flame');
    expect(animatedKind('Flame.002')).toBe('flame');
    expect(animatedKind('Pulse_gem')).toBe('pulse');
    expect(animatedKind('Spin.001')).toBe('spin');
    expect(animatedKind('Gold')).toBe('gold');
    expect(animatedKind('Bed_frame')).toBeNull();
    expect(animatedKind('Table')).toBeNull();
  });

  it('las variantes se alternan en damero y nunca quedan dos iguales lado a lado', () => {
    const v = ['tile_a', 'tile_b'];
    const w = 10;
    for (const t of [11, 12, 13, 22, 23, 34]) {
      const here = kitVariantFor(t, w, v);
      expect(kitVariantFor(t + 1, w, v)).not.toBe(here);
      expect(kitVariantFor(t + w, w, v)).not.toBe(here);
    }
  });

  it('con una sola variante, todos los tiles la usan', () => {
    expect(kitVariantFor(5, 10, ['tile_a'])).toBe('tile_a');
    expect(kitVariantFor(16, 10, ['tile_a'])).toBe('tile_a');
  });
});
