import { describe, expect, it } from 'vitest';
import { duel, run, spawn } from './testUtils';

/** Un Goblin del jugador 1 junto al Corazón del jugador 2, en su suelo, con un defensor al lado. */
function atTheGates() {
  const { state, data } = duel();
  data.economy.hunger.risePerSecond = 0.0001;
  data.economy.sleep.risePerSecond = 0.0001;
  const heart = state.rooms.find((r) => r.type === 'heart' && r.owner === 2)!;
  const xs = heart.tiles.map((t) => t % state.width);
  const ys = heart.tiles.map((t) => Math.floor(t / state.width));
  // Un tile caminable del jugador 2 pegado al Corazón.
  let spot = -1;
  for (let y = Math.min(...ys) - 2; y <= Math.max(...ys) + 2 && spot < 0; y++)
    for (let x = Math.min(...xs) - 2; x <= Math.max(...xs) + 2 && spot < 0; x++) {
      const i = y * state.width + x;
      if (state.owner[i] === 2 && state.roomAt[i] === 0) spot = i;
    }
  const x = (spot % state.width) + 0.5;
  const y = Math.floor(spot / state.width) + 0.5;
  const attacker = spawn(state, data, 1, 'goblin', x, y, { mood: 80 });
  const defender = spawn(state, data, 2, 'goblin', x + 0.6, y, { mood: 80 });
  return { state, data, heart, attacker, defender };
}

describe('a por el Corazón', () => {
  it('en suelo enemigo, con el Corazón cerca y sin que la ataquen, lo asedia antes que pelear con un defensor', () => {
    const { state, data, heart, attacker } = atTheGates();
    expect(data.global.combat.heartSiegeRadius).toBeGreaterThan(0);
    run(state, data, 1);
    expect(attacker.goal).toBe('siege');
    expect(heart.tiles).toContain(attacker.targetId);
  });

  it('si la acaban de atacar, se defiende primero', () => {
    const { state, data, attacker } = atTheGates();
    attacker.attackedTick = state.tick;
    attacker.attackedBy = 0;
    run(state, data, 1);
    expect(attacker.goal).toBe('combat');
  });

  it('con radio 0 (desactivado) se comporta como antes: pelea con el defensor', () => {
    const { state, data, attacker } = atTheGates();
    data.global.combat.heartSiegeRadius = 0;
    run(state, data, 1);
    expect(attacker.goal).toBe('combat');
  });
});
