import { describe, expect, it } from 'vitest';
import { animatedPropMeshes } from './propLists';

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
});
