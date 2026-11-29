import { describe, expect, it } from 'vitest';
import { hpFillLayout } from './hpBar';

describe('barra de vida', () => {
  it('el relleno queda siempre dentro del fondo, pegado a la izquierda', () => {
    const w = 0.7;
    for (const f of [0, 0.1, 0.33, 0.5, 0.99, 1, 1.5]) {
      const { scaleX, offsetX } = hpFillLayout(f, w);
      const left = offsetX - (w * scaleX) / 2;
      const right = offsetX + (w * scaleX) / 2;
      expect(left).toBeCloseTo(-w / 2, 6);
      expect(right).toBeLessThanOrEqual(w / 2 + 1e-9);
      expect(scaleX).toBeGreaterThan(0);
    }
  });
});
