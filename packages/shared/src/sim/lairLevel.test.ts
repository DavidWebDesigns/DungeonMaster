import { describe, expect, it } from 'vitest';
import { freeLairTiles } from './lairs';
import { tickPortals } from './portal';
import { rulesOf } from './rules';
import { duel } from './testUtils';
import type { MatchState } from './types';

/** Una Guarida de `n` tiles del jugador 1 en la fila 60. */
function addLair(state: MatchState, n: number): void {
  const id = state.nextRoomId++;
  const tiles = Array.from({ length: n }, (_, k) => 60 * state.width + 5 + k);
  state.rooms.push({
    id,
    type: 'lair',
    owner: 1,
    tiles,
    timer: 0,
    stock: 0,
    piglets: 0,
    pigletTimer: 0,
  });
  for (const t of tiles) state.roomAt[t] = id;
}

/** Ticks hasta que el Portal del jugador 1 intenta atraer a alguien. */
function portalTicks(state: MatchState, data: ReturnType<typeof duel>['data']): number {
  const rules = rulesOf(data);
  const portal = state.rooms.find((r) => r.type === 'portal' && r.owner === 1)!;
  portal.timer = 0;
  for (let n = 1; n < 100000; n++) {
    tickPortals(state, rules, []);
    if (portal.timer === 0) return n;
  }
  return -1;
}

describe('Guarida de nivel 10', () => {
  it('da 3 camas más que tiles (13 con 10 tiles); con 9 tiles, solo 9', () => {
    const { state, data } = duel();
    const rules = rulesOf(data);
    expect(rules.roomDefs['lair']!.extraBedsAtMaxLevel).toBe(3);
    addLair(state, 9);
    expect(freeLairTiles(state, rules, 1)).toHaveLength(9);
    state.rooms.pop();
    addLair(state, 10);
    expect(freeLairTiles(state, rules, 1)).toHaveLength(13);
  });

  it('el Portal atrae un 25 % más a menudo', () => {
    const { state, data } = duel();
    data.global.portal.attractIntervalSeconds = 25;
    const slow = portalTicks(state, data);
    addLair(state, 10);
    const fast = portalTicks(state, data);
    expect(slow).toBe(250);
    expect(fast).toBe(200);
  });
});
