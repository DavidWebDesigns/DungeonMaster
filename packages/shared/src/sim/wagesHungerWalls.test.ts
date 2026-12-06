import { describe, expect, it } from 'vitest';
import { canDig } from './tasks';
import { rulesOf } from './rules';
import { duel, loadData, run, spawn } from './testUtils';

describe('día de pago, hambre y muros (datos reales)', () => {
  const data = loadData();

  it('el día de pago es cada 5 minutos', () => {
    expect(data.economy.paydayIntervalSeconds).toBe(300);
  });

  it('a los 4 minutos les dan ganas de comer y a los 8 quedan hambrientas (hambre al máximo)', () => {
    const { max, risePerSecond, eatThreshold } = data.economy.hunger;
    expect(eatThreshold / risePerSecond).toBeCloseTo(240, 0);
    expect(max / risePerSecond).toBeCloseTo(480, 0);
  });

  it('un muro reforzado tarda 3 veces más en excavarse que uno de tierra', () => {
    const t = (id: string) => data.terrain.find((k) => k.id === id)!.digSeconds!;
    expect(t('reinforcedWall')).toBe(3 * t('earth'));
  });
});

describe('ánimo por la comida', () => {
  /** Ánimo de una criatura sin cama ni sueldo tras 60 s con el hambre fija en `hunger`. */
  function moodAfter(hunger: number): number {
    const { state, data } = duel();
    const c = spawn(state, data, 1, 'goblin', 9.5, 9.5, { mood: 50, wageSat: 0, hunger });
    for (let s = 0; s < 60; s++) {
      run(state, data, 10);
      c.hunger = hunger;
      c.sleep = 0;
    }
    return c.mood;
  }

  it('mientras no está hambrienta la comida no le baja el ánimo; hambrienta, sí', () => {
    const { data } = duel();
    const max = data.economy.hunger.max;
    // Con ganas de comer pero sin llegar al máximo, igual que recién comida.
    expect(moodAfter(max - 1)).toBeCloseTo(moodAfter(0), 5);
    // Hambrienta: el ánimo cae bastante más.
    expect(moodAfter(max)).toBeLessThan(moodAfter(0) - 15);
  });
});

describe('Imps desocupados refuerzan muros', () => {
  it('un Imp sin trabajo refuerza un muro de tierra pegado a su suelo', () => {
    const { state, data } = duel();
    data.global.imps.loaf.chance = 0;
    const reinforced = data.terrain.findIndex((t) => t.id === 'reinforcedWall');
    const count = () =>
      state.terrain.filter((t, i) => t === reinforced && state.owner[i] === 1).length;
    expect(count()).toBe(0);
    run(state, data, 600);
    expect(count()).toBeGreaterThan(0);
    // Y ese muro cuesta excavarlo, pero se puede.
    const i = state.terrain.findIndex((t, k) => t === reinforced && state.owner[k] === 1);
    expect(canDig(state, rulesOf(data), i, 2)).toBe(true);
  });

  it('un Imp holgazaneando no refuerza nada', () => {
    const { state, data } = duel();
    for (const imp of state.imps) if (imp.owner === 1) imp.loafUntil = 1_000_000;
    run(state, data, 600);
    expect(state.tasks.some((t) => t.owner === 1 && t.kind === 'reinforce')).toBe(false);
  });

  it('con radio 0 no refuerza solo (así lo desactivan las pruebas)', () => {
    const { state, data } = duel();
    data.global.work.autoReinforceRadius = 0;
    data.global.imps.loaf.chance = 0;
    run(state, data, 600);
    expect(state.tasks.some((t) => t.owner === 1 && t.kind === 'reinforce')).toBe(false);
  });
});
