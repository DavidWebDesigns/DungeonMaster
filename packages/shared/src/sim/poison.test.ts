import { describe, expect, it } from 'vitest';
import { creatureMaxHp } from './creatureStats';
import { canBePoisoned, isPoisoned, poisonCreature } from './poison';
import { rulesOf } from './rules';
import { step } from './step';
import { buildRooms, duel, run, spawn } from './testUtils';
import type { SimEvent, Trap } from './types';

/** Partida con Guarida (camas) y una criatura propia envenenada lejos de su cama. */
function poisoned(type = 'goblin') {
  const { state, data } = duel();
  buildRooms(state, data, ['lair']);
  const c = spawn(state, data, 1, type, 9.5, 17.5);
  const events: SimEvent[] = [];
  poisonCreature(state, rulesOf(data), c, events);
  return { state, data, c, events };
}

describe('veneno', () => {
  it('envenena una vez (no se acumula) y avisa', () => {
    const { state, data, c, events } = poisoned();
    expect(isPoisoned(c)).toBe(true);
    expect(events).toEqual([{ type: 'poisoned', playerId: 1, creatureId: c.id, x: c.x, y: c.y }]);
    const since = c.poisonedSince;
    step(state, data);
    poisonCreature(state, rulesOf(data), c, events);
    expect(c.poisonedSince).toBe(since);
    expect(events).toHaveLength(1);
  });

  it('pierde el 2 % de su vida máxima cada 3 s mientras siga envenenada', () => {
    const { state, data, c } = poisoned();
    // Sin cama a la que ir, para medir solo el daño.
    c.beds = [];
    state.rooms = state.rooms.filter((r) => r.type !== 'lair');
    const max = creatureMaxHp(rulesOf(data), c);
    c.hp = max;
    // Se envenenó en el tick 0: el primer daño llega en el tick 30 (3 s).
    run(state, data, 30);
    expect(c.hp).toBe(max);
    run(state, data, 1);
    expect(c.hp).toBeCloseTo(max * 0.98, 5);
    run(state, data, 30);
    expect(c.hp).toBeCloseTo(max * 0.96, 5);
  });

  it('una envenenada va a dormir a su cama y al acostarse se cura', () => {
    const { state, data, c } = poisoned();
    const events = run(state, data, 600);
    expect(c.goal === 'bed' || !isPoisoned(c)).toBe(true);
    expect(isPoisoned(c)).toBe(false);
    expect(
      events.some((e) => e.type === 'poisonCured' && e.creatureId === c.id && e.by === 0),
    ).toBe(true);
  });

  it('las que no duermen (Esqueleto) y los Imps no se envenenan', () => {
    const { state, data } = duel();
    const rules = rulesOf(data);
    const sk = spawn(state, data, 1, 'skeleton', 4.5, 8.5);
    expect(canBePoisoned(rules, sk)).toBe(false);
    poisonCreature(state, rules, sk, []);
    expect(isPoisoned(sk)).toBe(false);
  });

  it('un Ángel caído va hacia la aliada envenenada y le quita el veneno', () => {
    const { state, data, c } = poisoned();
    // Sin camas: la envenenada se queda paseando cerca.
    c.beds = [];
    state.rooms = state.rooms.filter((r) => r.type !== 'lair');
    const angel = spawn(state, data, 1, 'fallenAngel', 4.5, 13.5);
    let cured: SimEvent | undefined;
    for (let i = 0; i < 400 && !cured; i++)
      cured = step(state, data).find((e) => e.type === 'poisonCured');
    expect(cured).toMatchObject({ creatureId: c.id, by: angel.id });
    expect(isPoisoned(c)).toBe(false);
  });

  it('la trampa de nube venenosa envenena a las criaturas enemigas cercanas', () => {
    const { state, data } = duel();
    buildRooms(state, data, ['trainingRoom', 'workshop']);
    const tile = 13 * state.width + 9;
    const trap: Trap = {
      id: state.nextTrapId++,
      type: 'poisonCloud',
      owner: 1,
      tile,
      built: true,
      readyAt: 0,
      hp: 900,
      usesLeft: 4,
      revealed: false,
      level: 1,
    };
    state.traps.push(trap);
    const enemy = spawn(state, data, 2, 'troll', 9.5, 13.5);
    const far = spawn(state, data, 2, 'troll', 9.5, 18.5);
    const own = spawn(state, data, 1, 'troll', 10.5, 13.5);
    step(state, data);
    expect(isPoisoned(enemy)).toBe(true);
    expect(isPoisoned(far)).toBe(false);
    expect(isPoisoned(own)).toBe(false);
    expect(trap.usesLeft).toBe(3);
  });
});
