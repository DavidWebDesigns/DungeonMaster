import { describe, expect, it } from 'vitest';
import { buildRooms, duel, run, spawn } from './testUtils';

/** Un Goblin hambriento junto al Criadero, que tiene comida y ningún cerdito. */
function hungryAtHatchery() {
  const { state, data } = duel();
  data.global.work.autoReinforceRadius = 0;
  buildRooms(state, data, ['hatchery']);
  const room = state.rooms.find((r) => r.type === 'hatchery')!;
  room.stock = 3;
  room.piglets = 0;
  room.timer = -1_000_000;
  const t = room.tiles[0]!;
  const c = spawn(
    state,
    data,
    1,
    'goblin',
    (t % state.width) + 0.5,
    Math.floor(t / state.width) + 0.5,
    {
      hunger: 80,
    },
  );
  return { state, data, c, room };
}

describe('comer lleva su tiempo', () => {
  it('coge la comida, se queda comiendo eatSeconds en el sitio y después queda libre', () => {
    const { state, data, c, room } = hungryAtHatchery();
    let ateAt = -1;
    for (let n = 0; n < 200 && ateAt < 0; n++) {
      const ev = run(state, data, 1);
      if (ev.some((e) => e.type === 'ate')) ateAt = state.tick;
    }
    expect(ateAt).toBeGreaterThan(0);
    expect(room.stock).toBe(2);
    expect(c.hunger).toBeLessThan(1);
    const { x, y } = c;
    const ticks = Math.round(data.economy.eatSeconds * data.global.tickRate);
    run(state, data, ticks - 3);
    expect(c.goal).toBe('hatchery');
    expect(c.mode).toBe('acting');
    expect([c.x, c.y]).toEqual([x, y]);
    run(state, data, 5);
    expect(c.goal).not.toBe('hatchery');
    // Solo una comida: no repite.
    expect(room.stock).toBe(2);
  });

  it('si la atacan mientras come, deja la comida', () => {
    const { state, data, c } = hungryAtHatchery();
    for (let n = 0; n < 200 && !(c.goal === 'hatchery' && c.mode === 'acting'); n++)
      run(state, data, 1);
    expect(c.mode).toBe('acting');
    c.attackedTick = state.tick;
    run(state, data, 1);
    expect(c.goal === 'hatchery' && c.mode === 'acting').toBe(false);
  });
});
