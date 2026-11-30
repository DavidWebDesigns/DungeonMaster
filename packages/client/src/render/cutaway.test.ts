import { describe, expect, it } from 'vitest';
import { behindStep, FRONT_WALL_FRACTION, shownHeight, withNeighbours } from './cutaway';
import { ISO, worldToScreen, pickTiles, defaultCamera } from './cameraMath';

const W = 8;
const H = 8;
const WALL = ISO.wallHeight;
const LOW = WALL * FRONT_WALL_FRACTION;

/** Mapa de muros con un callejón horizontal en z = 4 (de x = 1 a 6). */
function alley(): number[] {
  const h = new Array<number>(W * H).fill(WALL);
  for (let x = 1; x <= 6; x++) h[4 * W + x] = 0.1;
  return h;
}

describe('muros delanteros bajos', () => {
  it('detrás es lo contrario de donde está la cámara, para cada giro', () => {
    expect(behindStep(0)).toEqual({ dx: -1, dz: -1 });
    expect(behindStep(1)).toEqual({ dx: -1, dz: 1 });
    expect(behindStep(2)).toEqual({ dx: 1, dz: 1 });
    expect(behindStep(3)).toEqual({ dx: 1, dz: -1 });
  });

  it('se bajan los muros que tapan el callejón; el de detrás y los lejanos no', () => {
    const h = alley();
    const at = (i: number) => h[i];
    // Giro 0: la cámara está hacia +z, así que tapa la fila z = 5.
    expect(shownHeight(at, W, H, 5 * W + 3, 0)).toBe(LOW);
    expect(shownHeight(at, W, H, 3 * W + 3, 0)).toBe(WALL);
    // La segunda fila, también a tres cuartos; la tercera, entera.
    expect(shownHeight(at, W, H, 6 * W + 3, 0)).toBe(LOW);
    expect(shownHeight(at, W, H, 7 * W + 3, 0)).toBe(WALL);
    // El suelo no cambia.
    expect(shownHeight(at, W, H, 4 * W + 3, 0)).toBe(0.1);
    // Girada media vuelta, se baja la otra fila.
    expect(shownHeight(at, W, H, 3 * W + 3, 2)).toBe(LOW);
    expect(shownHeight(at, W, H, 5 * W + 3, 2)).toBe(WALL);
    // En primera persona no se baja nada.
    expect(shownHeight(at, W, H, 5 * W + 3, -1)).toBe(WALL);
  });

  it('con el muro de delante bajado, el suelo del callejón se puede apuntar en toda su anchura (o su cara)', () => {
    const h = alley();
    const shown = h.map((_, i) => shownHeight((k) => h[k], W, H, i, 0));
    const cam = { ...defaultCamera({ x: 3, y: 4 }), zoom: 4 };
    const heights = (t: { x: number; y: number }) => shown[t.y * W + t.x] ?? 0;
    for (const fx of [0.2, 0.5, 0.8])
      for (const fz of [0.2, 0.5, 0.8]) {
        const s = worldToScreen(cam, 3 + fx, 0.1, 4 + fz);
        const hit = pickTiles(cam, s.nx, s.ny, heights, { width: W, height: H });
        // O se ve el suelo, o la cara del muro de delante (elige el suelo de delante), o su tapa (el suelo escondido).
        const tile = hit && heights(hit.tile) >= 0.5 ? hit.floorBefore : hit?.tile;
        expect(tile ?? hit?.floorBehind, `${fx},${fz}`).toEqual({ x: 3, y: 4 });
      }
  });

  it('al cambiar un tile se recalculan él y los que tiene a 2 tiles', () => {
    expect(withNeighbours([0], W, H)).toEqual([
      0,
      1,
      2,
      W,
      W + 1,
      W + 2,
      2 * W,
      2 * W + 1,
      2 * W + 2,
    ]);
    expect(withNeighbours([2 * W + 2], W, H)).toHaveLength(25);
  });
});
