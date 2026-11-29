import { describe, expect, it } from 'vitest';
import { creatureMaxHp } from './creatureStats';
import { tileIndex } from './grid';
import { newCreature } from './portal';
import { rulesOf } from './rules';
import { buildRooms, matchAtCorner0, run } from './testUtils';
import type { Creature, MatchState } from './types';
import type { DataSet } from '../data';

/** Tile reclamado sin sala (en esta partida de pruebas no se construye la Guarida). */
const PLAIN = { x: 2, y: 11 };
/** Centro del Cementerio de ROOM_SPOTS. */
const GRAVE = { x: 6, y: 18 };

function world() {
  const m = matchAtCorner0();
  m.data.global.portal.attractIntervalSeconds = 100000;
  m.data.economy.paydayIntervalSeconds = 100000;
  buildRooms(m.state, m.data, ['library', 'graveyard']);
  m.state.imps = m.state.imps.filter((i) => i.owner !== 1);
  return m;
}

function spawn(state: MatchState, data: DataSet, type: string, at: { x: number; y: number }) {
  const rules = rulesOf(data);
  const c = newCreature(state, rules, 1, type, tileIndex(state, at.x, at.y));
  state.creatures.push(c);
  return { c, max: creatureMaxHp(rules, c) };
}

/** Avanza `ticks` dejando la criatura quieta en `at` (para medir la curación sin que pasee). */
function runAt(
  state: MatchState,
  data: DataSet,
  c: Creature,
  at: { x: number; y: number },
  ticks: number,
) {
  for (let i = 0; i < ticks; i++) {
    c.x = at.x + 0.5;
    c.y = at.y + 0.5;
    run(state, data, 1);
  }
}

describe('el Esqueleto se regenera fuera de combate', () => {
  it('los datos: 1 % de la vida máxima por segundo, ×3 y solo en el Cementerio', () => {
    const { data } = world();
    const a = data.abilities.find((x) => x.id === 'skeletonRegen')!;
    expect(a.effect).toEqual({
      type: 'regen',
      hpFractionPerSecond: 0.01,
      roomBonus: { room: 'graveyard', multiplier: 3 },
      roomOnly: true,
    });
    expect(data.creatures.find((c) => c.id === 'skeleton')!.abilities).toContain('skeletonRegen');
  });

  it('fuera del Cementerio no se cura (no descansa ni tiene cama)', () => {
    const { state, data } = world();
    const { c, max } = spawn(state, data, 'skeleton', PLAIN);
    c.hp = max * 0.5;
    runAt(state, data, c, PLAIN, 10);
    expect(c.hp).toBe(max * 0.5);
    expect(c.beds).toEqual([]);
  });

  it('herido, se va a pasear por su Cementerio y allí se cura', () => {
    const { state, data } = world();
    const { c, max } = spawn(state, data, 'skeleton', PLAIN);
    c.hp = max * 0.5;
    const grave = state.rooms.find((r) => r.type === 'graveyard')!;
    let onGrave = false;
    for (let i = 0; i < 300 && !onGrave; i++) {
      run(state, data, 1);
      onGrave = grave.tiles.includes(Math.floor(c.y) * state.width + Math.floor(c.x));
    }
    expect(onGrave).toBe(true);
    run(state, data, 100);
    expect(c.hp).toBeGreaterThan(max * 0.5);
  });

  it('sobre su Cementerio, tres veces más rápido', () => {
    const { state, data } = world();
    const { c, max } = spawn(state, data, 'skeleton', GRAVE);
    c.hp = max * 0.5;
    runAt(state, data, c, GRAVE, 10);
    expect(c.hp).toBeCloseTo(max * 0.53, 3);
  });

  it('el Cementerio de otro jugador no da el bonus', () => {
    const { state, data } = world();
    const graveyard = state.rooms.find((r) => r.type === 'graveyard')!;
    graveyard.owner = 2;
    const { c, max } = spawn(state, data, 'skeleton', GRAVE);
    c.hp = max * 0.5;
    runAt(state, data, c, GRAVE, 10);
    expect(c.hp).toBe(max * 0.5);
  });

  it('en combate no se regenera', () => {
    const { state, data } = world();
    const { c, max } = spawn(state, data, 'skeleton', GRAVE);
    c.hp = max * 0.5;
    for (let i = 0; i < 10; i++) {
      c.attackedTick = state.tick;
      runAt(state, data, c, GRAVE, 1);
    }
    expect(c.hp).toBe(max * 0.5);
  });

  it('nunca pasa de la vida máxima', () => {
    const { state, data } = world();
    const { c, max } = spawn(state, data, 'skeleton', GRAVE);
    c.hp = max - 1;
    runAt(state, data, c, GRAVE, 20);
    expect(c.hp).toBe(max);
  });

  it('una criatura sin la pasiva (Goblin) no se regenera fuera de la cama', () => {
    const { state, data } = world();
    const { c, max } = spawn(state, data, 'goblin', PLAIN);
    c.hp = max * 0.5;
    runAt(state, data, c, PLAIN, 10);
    expect(c.hp).toBe(max * 0.5);
  });
});

describe('el Esqueleto no come, no duerme ni cobra', () => {
  it('los datos lo dicen', () => {
    const { data } = world();
    const def = data.creatures.find((c) => c.id === 'skeleton')!;
    expect(def.needs).toMatchObject({ eats: false, sleeps: false, paid: false });
    expect(def.base.wage).toBe(0);
    expect(def.base.lairTiles).toBe(0);
  });

  it('tras varios días de pago sigue sin hambre, sin sueño, sin cama y sin cobrar', () => {
    const { state, data } = world();
    data.economy.paydayIntervalSeconds = 10;
    const { c } = spawn(state, data, 'skeleton', PLAIN);
    const gold = state.players[0]!.gold;
    const events = run(state, data, 600); // 60 s: 6 días de pago
    const me = state.creatures.find((x) => x.id === c.id)!;
    expect(me).toBeDefined();
    expect(me.hunger).toBe(0);
    expect(me.sleep).toBe(0);
    expect(me.beds).toEqual([]);
    expect(events.some((e) => e.type === 'paid' && e.creatureId === c.id)).toBe(false);
    expect(state.players[0]!.gold).toBe(gold);
  });
});

describe('Huesos frágiles: el Esqueleto estalla al caer', () => {
  it('no queda derrotado ni deja cadáver: desaparece en el acto', () => {
    const { state, data } = world();
    expect(data.global.downed.seconds).toBeGreaterThan(0);
    const { c } = spawn(state, data, 'skeleton', PLAIN);
    c.reassembled = true; // sin la segunda oportunidad de Rearmarse
    c.hp = 0;
    const corpses = state.corpses.length;
    const events = run(state, data, 1);
    expect(state.creatures.some((x) => x.id === c.id)).toBe(false);
    expect(state.corpses.length).toBe(corpses);
    expect(events.some((e) => e.type === 'creatureDowned')).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'creatureShattered', creatureId: c.id }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'creatureDied', creatureId: c.id }),
    );
  });

  it('Rearmarse sigue funcionando antes de estallar', () => {
    const { state, data } = world();
    data.abilities.find((a) => a.id === 'skeletonReassemble')!.effect = {
      type: 'reassemble',
      chance: 1,
      hpFraction: 0.3,
    };
    const { c } = spawn(state, data, 'skeleton', PLAIN);
    c.hp = 0;
    run(state, data, 1);
    expect(state.creatures.find((x) => x.id === c.id)?.hp).toBeGreaterThan(0);
  });

  it('una criatura sin la pasiva (Goblin) sigue quedando derrotada', () => {
    const { state, data } = world();
    const { c } = spawn(state, data, 'goblin', PLAIN);
    c.hp = 0;
    const events = run(state, data, 1);
    expect(state.creatures.find((x) => x.id === c.id)?.downedUntil).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'creatureShattered')).toBe(false);
  });
});
