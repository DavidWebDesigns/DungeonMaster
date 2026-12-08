import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { impMaxHp } from './creatureStats';
import { gainImpXp } from './imps';
import { newCreature } from './portal';
import { rulesOf } from './rules';
import { step } from './step';
import { buildRooms, matchAtCorner0, run } from './testUtils';
import type { MatchState, SimEvent } from './types';

/** Un cadáver ya enterrado en el Cementerio del jugador 1, a punto de levantarse. */
function buriedCorpse(state: MatchState) {
  const room = state.rooms.find((r) => r.type === 'graveyard' && r.owner === 1)!;
  const tile = room.tiles[0]!;
  state.corpses.push({
    id: state.nextCorpseId++,
    type: 'goblin',
    level: 1,
    origin: 2,
    x: (tile % state.width) + 0.5,
    y: Math.floor(tile / state.width) + 0.5,
    carriedBy: 0,
    buriedIn: room.id,
    riseAt: state.tick,
    born: state.tick,
  });
}

describe('Cementerio: cada 10 Esqueletos, un Vampiro', () => {
  it('el décimo Esqueleto levantado trae además un Vampiro; el noveno, no', () => {
    const { state, data } = matchAtCorner0();
    buildRooms(state, data, ['lair', 'library', 'graveyard']);
    const me = state.players[0]!;
    me.skeletonsRaised = 8;
    buriedCorpse(state);
    step(state, data);
    expect(me.skeletonsRaised).toBe(9);
    expect(state.creatures.some((c) => c.type === 'vampire')).toBe(false);
    buriedCorpse(state);
    const events = step(state, data);
    expect(me.skeletonsRaised).toBe(10);
    const vampire = state.creatures.find((c) => c.type === 'vampire');
    expect(vampire?.owner).toBe(1);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'creatureSummoned', playerId: 1, creatureId: vampire!.id }),
    );
  });

  it('si el décimo Esqueleto ocupa la última cama, el Vampiro espera (con aviso) y sale al quedar una libre', () => {
    const { state, data } = matchAtCorner0();
    buildRooms(state, data, ['lair', 'library', 'graveyard']);
    const rules = rulesOf(data);
    const me = state.players[0]!;
    const beds = state.rooms
      .filter((r) => r.owner === 1 && r.type === 'lair')
      .reduce((n, r) => n + r.tiles.length, 0);
    const lair = state.rooms.find((r) => r.owner === 1 && r.type === 'lair')!.tiles[0]!;
    // Queda una sola cama: la ocupa el décimo Esqueleto y el Vampiro no tiene sitio.
    for (let k = 0; k < beds - 1; k++)
      state.creatures.push(newCreature(state, rules, 1, 'goblin', lair));
    me.skeletonsRaised = 9;
    buriedCorpse(state);
    const events = step(state, data);
    expect(me.skeletonsRaised).toBe(10);
    expect(state.creatures.some((c) => c.type === 'vampire')).toBe(false);
    expect(events).toContainEqual({ type: 'summonWaiting', playerId: 1, creature: 'vampire' });
    expect(me.graveSummons).toBe(0);
    // Se va un Goblin: en el siguiente segundo sale el Vampiro debido, una sola vez.
    state.creatures = state.creatures.filter(
      (c) => c.id !== state.creatures.find((k) => k.type === 'goblin')!.id,
    );
    const later: SimEvent[] = [];
    for (let i = 0; i < 30; i++) later.push(...step(state, data));
    expect(state.creatures.filter((c) => c.type === 'vampire')).toHaveLength(1);
    expect(me.graveSummons).toBe(1);
    expect(later.filter((e) => e.type === 'creatureSummoned')).toHaveLength(1);
  });

  it('una partida guardada sin el contador da por invocados los Vampiros que ya tocaron', () => {
    const { state, data } = matchAtCorner0();
    buildRooms(state, data, ['lair', 'library', 'graveyard']);
    const me = state.players[0]! as { graveSummons?: number; skeletonsRaised: number };
    me.skeletonsRaised = 23;
    delete me.graveSummons;
    for (let i = 0; i < 20; i++) step(state, data);
    expect(me.graveSummons).toBe(2);
    expect(state.creatures.some((c) => c.type === 'vampire')).toBe(false);
  });

  it('con la población al máximo de la Guarida, el Esqueleto espera a que haya sitio', () => {
    const { state, data } = matchAtCorner0();
    buildRooms(state, data, ['lair', 'library', 'graveyard']);
    const rules = rulesOf(data);
    const beds = state.rooms
      .filter((r) => r.owner === 1 && r.type === 'lair')
      .reduce((n, r) => n + r.tiles.length, 0);
    const lair = state.rooms.find((r) => r.owner === 1 && r.type === 'lair')!.tiles[0]!;
    for (let k = 0; k < beds; k++)
      state.creatures.push(newCreature(state, rules, 1, 'goblin', lair));
    buriedCorpse(state);
    step(state, data);
    expect(state.creatures.some((c) => c.type === 'skeleton')).toBe(false);
    expect(state.corpses).toHaveLength(1);
    // Queda sitio: se levanta (lo vuelve a intentar cada segundo).
    state.creatures.pop();
    run(state, data, 12);
    expect(state.creatures.some((c) => c.type === 'skeleton')).toBe(true);
  });

  it('un cadáver sin enterrar se pudre a los 2 minutos', () => {
    const { state, data } = matchAtCorner0();
    expect(data.global.downed.corpseDecaySeconds).toBe(120);
    state.corpses.push({
      id: state.nextCorpseId++,
      type: 'goblin',
      level: 1,
      origin: 2,
      x: 30.5,
      y: 30.5,
      carriedBy: 0,
      buriedIn: 0,
      riseAt: 0,
      born: state.tick,
    });
    run(state, data, 1190);
    expect(state.corpses).toHaveLength(1);
    run(state, data, 20);
    expect(state.corpses).toHaveLength(0);
  });
});

describe('niveles de los Imps', () => {
  it('suben trabajando: 15 × nivel de experiencia por nivel, +15 % de vida por nivel, hasta el 15', () => {
    const { state, data } = matchAtCorner0();
    const rules = rulesOf(data);
    const imp = state.imps.find((i) => i.owner === 1)!;
    expect(imp).toMatchObject({ level: 1, xp: 0 });
    const base = impMaxHp(rules, imp);
    const events: SimEvent[] = [];
    // 1,2 de experiencia por segundo de trabajo: 12 s dan 14,4 (aún nivel 1) y 13 s, 15,6 (nivel 2).
    expect(data.global.imps.leveling.xpPerWorkSecond).toBe(1.2);
    gainImpXp(state, rules, imp, 12, events);
    expect(imp.level).toBe(1);
    gainImpXp(state, rules, imp, 1, events);
    expect(imp.level).toBe(2);
    expect(impMaxHp(rules, imp)).toBeCloseTo(base * 1.15, 5);
    expect(imp.hp).toBeCloseTo(base * 1.15, 5);
    expect(events).toContainEqual(expect.objectContaining({ type: 'impLevelUp', level: 2 }));
    gainImpXp(state, rules, imp, 100000, events);
    expect(imp.level).toBe(15);
    expect(imp.xp).toBe(0);
    expect(impMaxHp(rules, imp)).toBeCloseTo(base * (1 + 0.15 * 14), 5);
  });

  it('ganan experiencia de verdad al excavar', () => {
    const { state, data } = matchAtCorner0();
    data.global.imps.loaf.chance = 0;
    state.players[0]!.rateCount = 0;
    const imps = state.imps.filter((i) => i.owner === 1);
    applyCommand(state, data, 1, {
      type: 'dig',
      tiles: Array.from({ length: 7 }, (_, k) => ({ x: 11, y: 3 + k })),
    });
    run(state, data, 300);
    expect(imps.some((i) => i.level > 1 || i.xp > 0)).toBe(true);
  });
});
