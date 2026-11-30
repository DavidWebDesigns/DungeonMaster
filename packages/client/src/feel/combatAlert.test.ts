import { describe, expect, it } from 'vitest';
import {
  FIGHT_SOUND_SECONDS,
  FLASH_SECONDS,
  edgePoint,
  flashIntensity,
  initialCombatAlert,
  isOnScreen,
  noteCombat,
  pruneCombat,
} from './combatAlert';
import { SOUND_RECIPES } from './sounds';

describe('aviso de combate fuera de la vista', () => {
  it('un combate que se ve en pantalla no avisa', () => {
    const s = initialCombatAlert();
    expect(noteCombat(s, 10, 10, 0, true)).toBe(false);
    expect(s.flashes).toHaveLength(0);
  });

  it('fuera de la vista enciende un destello y suena una vez, no a cada golpe', () => {
    const s = initialCombatAlert();
    expect(noteCombat(s, 10, 10, 0, false)).toBe(true);
    expect(noteCombat(s, 11, 10, 0.5, false)).toBe(false);
    expect(s.flashes).toHaveLength(1);
    // El mismo combate vuelve a sonar pasado su tiempo.
    expect(noteCombat(s, 11, 11, FIGHT_SOUND_SECONDS + 1, false)).toBe(true);
  });

  it('dos combates lejos son dos destellos', () => {
    const s = initialCombatAlert();
    noteCombat(s, 10, 10, 0, false);
    noteCombat(s, 40, 40, 10, false);
    expect(s.flashes).toHaveLength(2);
  });

  it('el destello late y se apaga tras el último golpe', () => {
    const s = initialCombatAlert();
    noteCombat(s, 10, 10, 0, false);
    const f = s.flashes[0]!;
    expect(flashIntensity(f, 0)).toBeCloseTo(1, 5);
    expect(flashIntensity(f, FLASH_SECONDS * 0.5)).toBeGreaterThan(0);
    expect(flashIntensity(f, FLASH_SECONDS + 0.1)).toBe(0);
    pruneCombat(s, FLASH_SECONDS + 0.1);
    expect(s.flashes).toHaveLength(0);
  });

  it('el destello va al borde en la dirección del combate', () => {
    const right = edgePoint(3, 0);
    expect(right.left).toBe(1);
    expect(right.top).toBe(0.5);
    expect(right.angle).toBeCloseTo(0, 9);
    const up = edgePoint(0, 2);
    expect(up.left).toBeCloseTo(0.5, 9);
    expect(up.top).toBeCloseTo(0, 9);
    const corner = edgePoint(-4, -4);
    expect(corner.left).toBeCloseTo(0, 9);
    expect(corner.top).toBeCloseTo(1, 9);
    expect(isOnScreen(0.2, -0.3)).toBe(true);
    expect(isOnScreen(1.4, 0)).toBe(false);
  });

  it('hay sonido de alerta de combate', () => {
    expect(SOUND_RECIPES.combat.length).toBeGreaterThan(0);
    for (const l of SOUND_RECIPES.combat) expect(l.gain).toBeLessThanOrEqual(0.3);
  });
});
