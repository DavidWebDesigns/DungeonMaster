import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { attractionCandidates, slotCapacity } from './portal';
import { rulesOf } from './rules';
import { step } from './step';
import { buildRooms, matchAtCorner0 } from './testUtils';

const PORTAL_TILE = 9 * 64 + 9;

/** Partida con Guarida (y, si se pide, una Prisión de 6 tiles), sin llegadas por el Portal. */
function world(prison: boolean) {
  const m = matchAtCorner0();
  m.data.global.portal.attractIntervalSeconds = 100000;
  buildRooms(m.state, m.data, ['lair']);
  if (prison) {
    const res = applyCommand(m.state, m.data, 1, {
      type: 'buildRoom',
      room: 'prison',
      rect: { x: 9, y: 11, w: 2, h: 3 },
    });
    if (!res.ok) throw new Error(`no se pudo construir la Prisión: ${res.error}`);
    step(m.state, m.data);
  }
  return m;
}

describe('Fantasma', () => {
  it('lo atrae la Prisión: con Guarida y Prisión puede llegar; sin Prisión, no', () => {
    const without = world(false);
    const types = (m: ReturnType<typeof world>) =>
      attractionCandidates(m.state, rulesOf(m.data), 1, PORTAL_TILE).candidates.map((c) => c.type);
    expect(types(without)).not.toContain('ghost');
    expect(types(world(true))).toContain('ghost');
  });

  it('tiene un cupo por cada 3 tiles de Prisión', () => {
    const { state, data } = world(true);
    const tiles = state.rooms
      .filter((r) => r.owner === 1 && r.type === 'prison')
      .reduce((n, r) => n + r.tiles.length, 0);
    const ghost = data.creatures.find((c) => c.id === 'ghost')!;
    expect(tiles).toBe(6);
    expect(slotCapacity(state, 1, ghost)).toBe(Math.floor(tiles / 3));
  });

  it('no come pero duerme y cobra; sus habilidades se abren a los niveles 1, 3 y 5', () => {
    const { data } = matchAtCorner0();
    const ghost = data.creatures.find((c) => c.id === 'ghost')!;
    expect(ghost.needs).toEqual({ eats: false, sleeps: true, paid: true, hasMood: true });
    const levels = (ghost.abilities ?? []).map(
      (id) => data.abilities.find((a) => a.id === id)!.unlockLevel,
    );
    expect(levels).toEqual([1, 3, 5]);
    const incorporeal = data.abilities.find((a) => a.id === 'ghostIncorporeal')!;
    expect(incorporeal.effect).toEqual({ type: 'immunity', to: ['fear', 'poison'] });
  });
});
