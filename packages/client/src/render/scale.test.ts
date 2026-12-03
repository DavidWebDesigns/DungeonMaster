import { describe, expect, it } from 'vitest';
import {
  CHARACTER_GROWTH,
  IMP_HEIGHT,
  IMP_RADIUS,
  TILE_GROWTH,
  TILE_TO_IMP_WIDTH,
  UNIT_SCALE,
} from './scale';

describe('proporciones', () => {
  it('el lado de un tile mide unas 3,85 veces el ancho de un Imp (tiles agrandados y, después, personajes dos veces al doble)', () => {
    expect(CHARACTER_GROWTH).toBe(4);
    expect(TILE_TO_IMP_WIDTH).toBeGreaterThanOrEqual(3.75);
    expect(TILE_TO_IMP_WIDTH).toBeLessThanOrEqual(3.95);
    expect((UNIT_SCALE * TILE_GROWTH) / CHARACTER_GROWTH).toBeCloseTo(1, 10);
    expect(TILE_TO_IMP_WIDTH).toBeCloseTo((1 / (2 * 0.11)) * (TILE_GROWTH / CHARACTER_GROWTH), 5);
  });

  it('el Imp cabe de sobra dentro de un tile y no es más alto que un muro', () => {
    expect(IMP_RADIUS * 2).toBeLessThan(0.5);
    expect(IMP_HEIGHT).toBeLessThan(1);
  });
});
