import { describe, expect, it } from 'vitest';
import { SLEEP_Z_COUNT, SLEEP_Z_PERIOD, sleepZs, zGlyphPixels } from './sleepZs';

describe('ZzZz sobre los Imps holgazanes', () => {
  it('hay varias zetas a la vez, a distintas alturas y tamaños', () => {
    const zs = sleepZs(0.3);
    expect(zs).toHaveLength(SLEEP_Z_COUNT);
    const heights = new Set(zs.map((z) => z.y.toFixed(3)));
    expect(heights.size).toBe(SLEEP_Z_COUNT);
  });

  it('cada zeta sube y crece al subir, y se desvanece arriba', () => {
    const at = (t: number) => sleepZs(t)[0]!;
    const low = at(SLEEP_Z_PERIOD * 0.2);
    const high = at(SLEEP_Z_PERIOD * 0.6);
    expect(high.y).toBeGreaterThan(low.y);
    expect(high.size).toBeGreaterThan(low.size);
    expect(at(SLEEP_Z_PERIOD * 0.99).alpha).toBeLessThan(0.1);
    expect(at(SLEEP_Z_PERIOD * 0.5).alpha).toBe(1);
  });

  it('es un bucle: se repite cada periodo', () => {
    const a = sleepZs(0.5, 1.1);
    const b = sleepZs(0.5 + SLEEP_Z_PERIOD, 1.1);
    a.forEach((z, k) => expect(b[k]!.y).toBeCloseTo(z.y, 9));
  });
});

describe('la letra Z de la textura', () => {
  it('blanca en las barras y la diagonal, borde oscuro alrededor y transparente en las esquinas', () => {
    const n = 64;
    const px = zGlyphPixels(n);
    const at = (x: number, y: number) => Array.from(px.slice((y * n + x) * 4, (y * n + x) * 4 + 4));
    expect(at(32, 14)).toEqual([242, 240, 255, 255]); // barra de arriba
    expect(at(32, 49)).toEqual([242, 240, 255, 255]); // barra de abajo
    expect(at(32, 32)).toEqual([242, 240, 255, 255]); // centro de la diagonal
    expect(at(1, 1)[3]).toBe(0);
    expect(at(14, 30)[3]).toBe(0); // hueco entre la diagonal y el lado izquierdo
  });
});
