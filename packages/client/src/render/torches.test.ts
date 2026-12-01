import { describe, expect, it } from 'vitest';
import { TORCH_REACH, TORCH_SPACING, torchGlow, torchSpots, warmed } from './torches';

/** Mapa de prueba: '#' muro, '.' suelo con dueño, ' ' suelo sin dueño. */
function grid(rows: string[]) {
  const width = rows[0]!.length;
  const height = rows.length;
  const at = (i: number) => rows[Math.floor(i / width)]![i % width]!;
  return {
    width,
    height,
    isWall: (i: number) => at(i) === '#',
    isLit: (i: number) => at(i) === '.',
  };
}

describe('antorchas de pared', () => {
  it('cuelgan de muros junto a suelo con dueño, cada pocos tiles', () => {
    const g = grid(['##########', '..........', '..........']);
    const spots = torchSpots(g.width, g.height, g.isWall, g.isLit);
    // Fila 0: x + 0 múltiplo de 5 → x = 0 y 5.
    expect(spots.map((s) => s.wall)).toEqual([0, TORCH_SPACING]);
    expect(spots[0]).toEqual({ wall: 0, floor: 10, dx: 0, dy: 1 });
  });

  it('no hay antorchas junto a suelo sin dueño ni en el suelo', () => {
    const g = grid(['##########', '          ']);
    expect(torchSpots(g.width, g.height, g.isWall, g.isLit)).toEqual([]);
  });

  it('en una columna de muro también se reparten', () => {
    const rows = Array.from({ length: 10 }, () => '#.');
    const g = grid(rows);
    const spots = torchSpots(g.width, g.height, g.isWall, g.isLit);
    // x = 0: 2y múltiplo de 5 → y = 0 y 5.
    expect(spots.map((s) => Math.floor(s.wall / 2))).toEqual([0, 5]);
    expect(spots.every((s) => s.dx === 1 && s.dy === 0)).toBe(true);
  });

  it('la luz es más fuerte junto a la antorcha y se apaga con la distancia', () => {
    const glow = torchGlow(10, 6, [{ wall: 5, floor: 15, dx: 0, dy: 1 }]);
    const at = (x: number, y: number) => glow[y * 10 + x] as number;
    expect(at(5, 1)).toBeGreaterThan(at(5, 2));
    expect(at(5, 2)).toBeGreaterThan(at(5, 3));
    expect(at(5, 1 + Math.ceil(TORCH_REACH))).toBe(0);
    expect(at(0, 5)).toBe(0);
  });

  it('la luz aclara y calienta el color', () => {
    expect(warmed([0.4, 0.4, 0.4], 0)).toEqual([0.4, 0.4, 0.4]);
    const [r, g, b] = warmed([0.4, 0.4, 0.4], 1);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(b).toBeGreaterThanOrEqual(0.4);
  });
});
