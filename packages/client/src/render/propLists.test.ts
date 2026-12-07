import { describe, expect, it } from 'vitest';
import { animatedPropMeshes, roomPropKey } from './propLists';

describe('mallas animadas de los muebles', () => {
  it('junta las cuatro listas sin repetir (para desecharlas todas al rehacer las salas)', () => {
    const got = animatedPropMeshes({
      pulsing: ['gema', 'llama'],
      spinning: ['ruleta'],
      flickering: ['llama', 'brasa'],
      treasuryBlocks: [{ mesh: 'oro0' }, { mesh: 'oro1' }],
    });
    expect(got.sort()).toEqual(['brasa', 'gema', 'llama', 'oro0', 'oro1', 'ruleta']);
  });

  it('la clave de una sala cambia al crecer, al cambiar de forma o de tipo; si no, es la misma', () => {
    const lair = { type: 'lair', tiles: [10, 11, 12] };
    expect(roomPropKey({ ...lair })).toBe(roomPropKey(lair));
    expect(roomPropKey({ ...lair, tiles: [10, 11, 12, 13] })).not.toBe(roomPropKey(lair));
    expect(roomPropKey({ ...lair, tiles: [10, 11, 20] })).not.toBe(roomPropKey(lair));
    expect(roomPropKey({ ...lair, type: 'library' })).not.toBe(roomPropKey(lair));
    expect(roomPropKey({ type: 'lair', tiles: [] })).toBe('lair:0:-1:-1');
  });
});
