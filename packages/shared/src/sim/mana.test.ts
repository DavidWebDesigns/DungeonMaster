import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import {
  createImpCost,
  impCount,
  manaMax,
  manaRegenBonus,
  manaRegenPerSecond,
  spellCooldownReduction,
} from './economy';
import { rulesOf } from './rules';
import { step } from './step';
import { extendTerritory, matchAtCorner0, run } from './testUtils';
import type { MatchState } from './types';
import type { DataSet } from '../data';

/** Territorio libre y oro de sobra; sin Portal ni día de pago que molesten. */
function world() {
  const m = matchAtCorner0();
  m.data.global.portal.attractIntervalSeconds = 100000;
  m.data.economy.paydayIntervalSeconds = 100000;
  extendTerritory(m.state, m.data);
  m.state.players[0]!.gold = 90000;
  m.state.players[0]!.mana = 0;
  return m;
}

function build(
  state: MatchState,
  data: DataSet,
  room: string,
  rect: { x: number; y: number; w: number; h: number },
) {
  const res = applyCommand(state, data, 1, { type: 'buildRoom', room, rect });
  expect(res.ok, `${room}: ${JSON.stringify(res)}`).toBe(true);
  step(state, data);
  state.players[0]!.mana = 0;
}

/** Templo con sus requisitos (Cámara de tortura y Cementerio, que pide Biblioteca), de `w`×`h` tiles. */
function buildTemple(state: MatchState, data: DataSet, w: number, h: number) {
  build(state, data, 'tortureChamber', { x: 2, y: 11, w: 1, h: 1 });
  build(state, data, 'library', { x: 4, y: 11, w: 1, h: 1 });
  build(state, data, 'graveyard', { x: 6, y: 11, w: 1, h: 1 });
  build(state, data, 'temple', { x: 2, y: 14, w, h });
}

describe('roomBonus: bonos que crecen con los tiles de una sala', () => {
  it('cada tile da su parte, el nivel máximo da el tope y varias salas suman sin pasarlo', () => {
    const { state, data } = world();
    const rules = rulesOf(data);
    expect(spellCooldownReduction(state, rules, 1)).toBe(0);
    build(state, data, 'library', { x: 2, y: 11, w: 3, h: 1 }); // 3 tiles × 2 %
    expect(spellCooldownReduction(state, rules, 1)).toBeCloseTo(0.06, 5);
    build(state, data, 'library', { x: 2, y: 14, w: 5, h: 2 }); // nivel 10: 15 %, y el total no pasa del 15 %
    expect(spellCooldownReduction(state, rules, 1)).toBeCloseTo(0.15, 5);
    // Solo cuentan las salas propias.
    expect(spellCooldownReduction(state, rules, 2)).toBe(0);
  });

  it('una Biblioteca de 8 tiles ya llega al tope (8 × 2 % = 16 %, se queda en 15 %)', () => {
    const { state, data } = world();
    build(state, data, 'library', { x: 2, y: 11, w: 4, h: 2 });
    expect(spellCooldownReduction(state, rulesOf(data), 1)).toBeCloseTo(0.15, 5);
  });
});

describe('Biblioteca: hechizos con menos enfriamiento', () => {
  it('con una Biblioteca de nivel 10, un hechizo tarda un 15 % menos en volver', () => {
    const { state, data } = world();
    build(state, data, 'library', { x: 2, y: 11, w: 5, h: 2 });
    state.players[0]!.mana = 1500;
    const res = applyCommand(state, data, 1, {
      type: 'castSpell',
      spell: 'createImp',
      target: { x: 3, y: 8 },
    });
    expect(res.ok).toBe(true);
    const before = state.tick;
    step(state, data);
    const spell = data.spells.find((x) => x.id === 'createImp')!;
    const full = Math.ceil(spell.cooldownSeconds * data.global.tickRate);
    expect(state.players[0]!.cooldowns['createImp']! - before).toBe(Math.ceil(full * 0.85));
  });
});

describe('Templo: maná más rápido', () => {
  it('cada tile de Templo acelera la regeneración un 2,5 %; el nivel 10 da +25 %', () => {
    const { state, data } = world();
    const rules = rulesOf(data);
    const before = manaRegenPerSecond(state, rules, 1);
    buildTemple(state, data, 3, 1);
    expect(manaRegenBonus(state, rules, 1)).toBeCloseTo(0.075, 5);
    expect(manaRegenPerSecond(state, rules, 1)).toBeCloseTo(before * 1.075, 5);
    build(state, data, 'temple', { x: 2, y: 16, w: 5, h: 2 });
    expect(manaRegenBonus(state, rules, 1)).toBeCloseTo(0.25, 5);
  });

  it('el maná sube de verdad cada segundo en esa cantidad y se pierde el bono al vender el Templo', () => {
    const { state, data } = world();
    buildTemple(state, data, 2, 1);
    const rules = rulesOf(data);
    const perSecond = manaRegenPerSecond(state, rules, 1);
    state.players[0]!.mana = 0;
    run(state, data, 100); // 10 s
    expect(state.players[0]!.mana).toBeCloseTo(perSecond * 10, 0);
    applyCommand(state, data, 1, { type: 'sellRoom', tile: { x: 2, y: 14 } });
    step(state, data);
    expect(manaRegenBonus(state, rules, 1)).toBe(0);
  });
});

describe('Cementerio: maná máximo', () => {
  it('el máximo es 1.500; cada tile de Cementerio suma 100 y uno de nivel 10, 1.500', () => {
    const { state, data } = world();
    const rules = rulesOf(data);
    expect(manaMax(state, rules, 1)).toBe(1500);
    build(state, data, 'library', { x: 2, y: 11, w: 1, h: 1 });
    build(state, data, 'graveyard', { x: 4, y: 11, w: 3, h: 1 });
    expect(manaMax(state, rules, 1)).toBe(1800);
    build(state, data, 'graveyard', { x: 2, y: 14, w: 5, h: 2 });
    expect(manaMax(state, rules, 1)).toBe(3000);
  });

  it('el maná no pasa del máximo, y si lo pasaba por un Cementerio vendido no se pierde', () => {
    const { state, data } = world();
    build(state, data, 'library', { x: 2, y: 11, w: 1, h: 1 });
    build(state, data, 'graveyard', { x: 2, y: 14, w: 2, h: 1 }); // +200
    state.players[0]!.mana = 1690;
    run(state, data, 100);
    expect(state.players[0]!.mana).toBe(1700);
    applyCommand(state, data, 1, { type: 'sellRoom', tile: { x: 2, y: 14 } });
    step(state, data);
    run(state, data, 50);
    expect(state.players[0]!.mana).toBe(1700);
  });
});

describe('Crear Imp', () => {
  it('cuesta 100 más 100 por cada Imp que ya tienes: el decimoquinto, 1.500; no hay un decimosexto', () => {
    const { state, data } = world();
    const rules = rulesOf(data);
    expect(impCount(state, 1)).toBe(4);
    expect(createImpCost(state, rules, 1)).toBe(500);
    while (impCount(state, 1) < 14) state.imps.push({ ...state.imps[0]!, id: state.nextImpId++ });
    expect(createImpCost(state, rules, 1)).toBe(1500);
    state.players[0]!.mana = 1500;
    expect(
      applyCommand(state, data, 1, {
        type: 'castSpell',
        spell: 'createImp',
        target: { x: 3, y: 8 },
      }).ok,
    ).toBe(true);
    step(state, data);
    expect(impCount(state, 1)).toBe(15);
    state.players[0]!.mana = 1500;
    state.players[0]!.cooldowns = {};
    expect(
      applyCommand(state, data, 1, {
        type: 'castSpell',
        spell: 'createImp',
        target: { x: 3, y: 8 },
      }),
    ).toEqual({ ok: false, error: 'LIMIT_REACHED' });
  });
});
