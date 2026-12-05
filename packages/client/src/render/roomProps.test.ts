import { describe, expect, it } from 'vitest';
import {
  animatedKind,
  brazierSpots,
  KIT_FULL_EMISSION,
  KIT_MAX_DIFFUSE,
  kitDiffuse,
  kitEmissive,
  kitLayout,
  kitPiecesOf,
  MAX_BRAZIERS,
  roomLook,
  type KitPieces,
} from './roomProps';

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

  it('las piezas del kit se reparten por el prefijo del nombre del nodo', () => {
    expect(
      kitPiecesOf([
        'tile_b',
        'floor_a',
        'edge_a',
        'corner_a',
        'wall_a',
        'tile_a',
        'center',
        'otro',
      ]),
    ).toEqual({
      floors: ['floor_a'],
      edges: ['edge_a'],
      corners: ['corner_a'],
      walls: ['wall_a'],
      tiles: ['tile_a', 'tile_b'],
      center: true,
    });
  });
});

const KIT: KitPieces = {
  floors: ['floor_a', 'floor_b'],
  edges: ['edge_a'],
  corners: ['corner_a'],
  walls: ['wall_a'],
  tiles: ['tile_a', 'tile_b', 'tile_c'],
  center: false,
};
const W = 10;
/** Sala rectangular de w x h tiles con la esquina en (x0, z0). */
const rect = (x0: number, z0: number, w: number, h: number) =>
  Array.from({ length: w * h }, (_, k) => (z0 + Math.floor(k / w)) * W + x0 + (k % w));
const kind = (p: { piece: string }) => p.piece.split('_')[0];

describe('kitLayout: la sala se viste entera, sin patrón de damero', () => {
  it('suelo en cada tile, sin girar y sin crecer', () => {
    const tiles = rect(1, 1, 3, 3);
    const floors = kitLayout(tiles, W, KIT).filter((p) => kind(p) === 'floor');
    expect(floors.map((p) => p.tile).sort()).toEqual([...tiles].sort());
    for (const f of floors) {
      expect(f.rot).toBe(0);
      expect(f.grows).toBe(false);
    }
  });

  it('un borde por cada lado que da fuera y una esquina por cada esquina exterior', () => {
    const l = kitLayout(rect(1, 1, 3, 2), W, KIT);
    expect(l.filter((p) => kind(p) === 'edge')).toHaveLength(2 * (3 + 2));
    expect(l.filter((p) => kind(p) === 'corner')).toHaveLength(4);
    // Una sala en L tiene 5 esquinas exteriores.
    const lShape = [11, 12, 13, 21, 31];
    expect(kitLayout(lShape, W, KIT).filter((p) => kind(p) === 'corner')).toHaveLength(5);
  });

  it('el borde se gira hacia su lado: +z sin girar, +x a 90 grados', () => {
    const l = kitLayout([55], W, KIT).filter((p) => kind(p) === 'edge');
    const rots = l.map((p) => Math.round((p.rot * 180) / Math.PI)).sort((a, b) => a - b);
    expect(rots).toEqual([-90, 0, 90, 180]);
  });

  it('la esquina +x +z queda sin girar', () => {
    const l = kitLayout(rect(1, 1, 2, 2), W, KIT).filter((p) => kind(p) === 'corner');
    const at = l.find((p) => p.tile === 22)!;
    expect(at.rot).toBeCloseTo(0);
  });

  it('los muebles del borde dan la espalda a fuera; los de dentro son de dentro', () => {
    const l = kitLayout(rect(1, 1, 4, 4), W, KIT).filter((p) => p.grows);
    expect(l).toHaveLength(16);
    const inner = new Set([22, 23, 32, 33]);
    for (const p of l) expect(kind(p)).toBe(inner.has(p.tile) ? 'tile' : 'wall');
    // Toda la fila de abajo (+z) mira igual: hacia dentro.
    const bottom = l.filter((p) => [42, 43].includes(p.tile));
    expect(new Set(bottom.map((p) => p.rot)).size).toBe(1);
    expect(bottom[0]!.rot).toBe(0);
  });

  it('con la cámara, los muebles de pared solo van en los lados de detrás (no tapan la sala)', () => {
    // Detrás = −x y −z: la fila de arriba (z = 1) y la columna de la izquierda (x = 1) llevan muebles de pared.
    const l = kitLayout(rect(1, 1, 4, 4), W, KIT, { dx: -1, dz: -1 }).filter((p) => p.grows);
    for (const p of l) {
      const x = p.tile % W;
      const z = Math.floor(p.tile / W);
      expect(kind(p)).toBe(x === 1 || z === 1 ? 'wall' : 'tile');
      if (kind(p) === 'wall') expect([Math.PI, -Math.PI / 2]).toContain(p.rot);
    }
  });

  it('dentro se mezclan variantes y giros (no se repite el mismo en fila)', () => {
    const l = kitLayout(rect(0, 0, 8, 8), W, { ...KIT, walls: [] }).filter((p) => p.grows);
    expect(new Set(l.map((p) => p.piece)).size).toBe(3);
    expect(new Set(l.map((p) => p.rot)).size).toBe(4);
  });

  it('con 3 variantes o más, ningún mueble repite el de su vecino de la izquierda o de arriba', () => {
    const tiles = rect(0, 0, 8, 8);
    const l = kitLayout(tiles, W, KIT).filter((p) => p.grows);
    const at = new Map(l.map((p) => [p.tile, p.piece]));
    const inner = l.filter((p) => kind(p) === 'tile');
    for (const p of inner) {
      if (p.tile % W > 0 && kind({ piece: at.get(p.tile - 1) ?? '' }) === 'tile')
        expect(at.get(p.tile - 1)).not.toBe(p.piece);
      if (kind({ piece: at.get(p.tile - W) ?? '' }) === 'tile')
        expect(at.get(p.tile - W)).not.toBe(p.piece);
    }
  });

  it('es siempre igual para la misma sala, y sin muebles de pared todos son de dentro', () => {
    const tiles = rect(2, 3, 3, 3);
    expect(kitLayout(tiles, W, KIT)).toEqual(kitLayout([...tiles].reverse(), W, KIT));
    const noWalls = kitLayout(tiles, W, { ...KIT, walls: [] }).filter((p) => p.grows);
    expect(noWalls.every((p) => kind(p) === 'tile')).toBe(true);
  });

  it('una sala no se sale por el borde del mapa a la fila de al lado', () => {
    // Tiles 9 (x=9) y 10 (x=0 de la fila siguiente) no son vecinos.
    const l = kitLayout([9, 10], W, KIT).filter((p) => kind(p) === 'edge');
    expect(l).toHaveLength(8);
  });
});

describe('colores de los kits: sin resplandor', () => {
  it('ningún canal pasa del tope, ni siquiera el blanco', () => {
    for (const c of [
      [1, 1, 1],
      [0.95, 0.68, 0.18],
      [0.62, 0.48, 0.22],
    ] as const)
      expect(Math.max(...kitDiffuse(c))).toBeLessThanOrEqual(KIT_MAX_DIFFUSE + 1e-9);
  });

  it('los colores oscuros se aclaran a gamma como las piezas en código, pero algo más oscuros', () => {
    const [r] = kitDiffuse([0.15, 0.085, 0.045]);
    expect(r).toBeGreaterThan(0.15);
    expect(r).toBeLessThan(Math.pow(0.15, 1 / 2.2));
  });

  it('solo el fuego brilla a plena fuerza; lo tenue queda tenue y sin brillo no hay brillo', () => {
    const fire = kitEmissive([1, 0.3, 0.05], KIT_FULL_EMISSION)!;
    expect(fire[0]).toBeCloseTo(1);
    const rune = kitEmissive([0.5, 0.04, 0.05], 0.6)!;
    expect(rune[0]).toBeLessThan(0.15);
    expect(kitEmissive([0, 0, 0], 1)).toBeNull();
  });
});
