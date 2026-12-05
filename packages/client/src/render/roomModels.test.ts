import { describe, expect, it } from 'vitest';
import { ccwToCw } from './roomModels';

describe('kits de sala: copia de la geometría', () => {
  it('invierte el giro de cada triángulo sin cambiar sus vértices', () => {
    expect([...ccwToCw([0, 1, 2, 3, 4, 5])]).toEqual([0, 2, 1, 3, 5, 4]);
  });

  it('dos veces deja los triángulos como estaban', () => {
    const tris = [7, 8, 9, 1, 0, 2];
    expect([...ccwToCw(ccwToCw(tris))]).toEqual(tris);
  });
});
