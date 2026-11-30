import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { step } from './step';
import { duel, run, spawn } from './testUtils';

function setup() {
  const m = duel();
  m.data.economy.paydayIntervalSeconds = 100000;
  m.data.economy.hunger.risePerSecond = 0.0001;
  m.data.economy.sleep.risePerSecond = 0.0001;
  m.state.players[0]!.mana = 5000;
  return m;
}

const heartCenter = (m: ReturnType<typeof setup>) => {
  const h = m.state.rooms.find((r) => r.owner === 1 && r.type === 'heart')!;
  const xs = h.tiles.map((t) => t % m.state.width);
  const ys = h.tiles.map((t) => Math.floor(t / m.state.width));
  return {
    x: (Math.min(...xs) + Math.max(...xs) + 1) / 2,
    y: (Math.min(...ys) + Math.max(...ys) + 1) / 2,
  };
};

describe('hechizo Retirada', () => {
  it('existe y cuesta maná como la Llamada a las armas', () => {
    const { data } = setup();
    const s = data.spells.find((k) => k.id === 'retreat')!;
    expect(s.effect.type).toBe('retreat');
    expect(s.target).toBe('visibleTile');
  });

  it('las criaturas propias en el círculo dejan de combatir y vuelven al Corazón; las de fuera, no', () => {
    const m = setup();
    const near = spawn(m.state, m.data, 1, 'goblin', 9.5, 8.5);
    const far = spawn(m.state, m.data, 1, 'goblin', 9.5, 30.5);
    near.goal = 'combat';
    const res = applyCommand(m.state, m.data, 1, {
      type: 'castSpell',
      spell: 'retreat',
      target: { x: 9, y: 8 },
    });
    expect(res.ok).toBe(true);
    step(m.state, m.data);
    expect(near.retreatUntil).toBeGreaterThan(m.state.tick);
    expect(far.retreatUntil).toBe(0);
    run(m.state, m.data, 2);
    expect(near.goal).toBe('retreat');
    // Llega al Corazón y la retirada termina.
    const h = heartCenter(m);
    const d0 = Math.hypot(near.x - h.x, near.y - h.y);
    run(m.state, m.data, 300);
    expect(near.retreatUntil).toBe(0);
    expect(Math.hypot(near.x - h.x, near.y - h.y)).toBeLessThan(Math.max(3.5, d0));
  });

  it('ignora a un enemigo al lado mientras se retira', () => {
    const m = setup();
    const c = spawn(m.state, m.data, 1, 'goblin', 9.5, 8.5);
    spawn(m.state, m.data, 2, 'troll', 10.5, 8.5, { mood: 50 });
    applyCommand(m.state, m.data, 1, {
      type: 'castSpell',
      spell: 'retreat',
      target: { x: 9, y: 8 },
    });
    run(m.state, m.data, 3);
    expect(c.goal).toBe('retreat');
  });

  it('cancela la Llamada a las armas en marcha', () => {
    const m = setup();
    applyCommand(m.state, m.data, 1, {
      type: 'castSpell',
      spell: 'callToArms',
      target: { x: 8, y: 4 },
    });
    step(m.state, m.data);
    expect(m.state.players[0]!.rallyTile).toBeGreaterThanOrEqual(0);
    m.state.players[0]!.cooldowns = {};
    applyCommand(m.state, m.data, 1, {
      type: 'castSpell',
      spell: 'retreat',
      target: { x: 8, y: 4 },
    });
    const events = run(m.state, m.data, 1);
    expect(m.state.players[0]!.rallyTile).toBe(-1);
    expect(events).toContainEqual({ type: 'rallyCancelled', playerId: 1 });
  });
});
