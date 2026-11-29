/**
 * Veneno (trampa de nube venenosa): una criatura envenenada pierde `poison.maxHpFraction` de su vida máxima cada
 * `poison.intervalSeconds` hasta que se acuesta en su cama, que la cura. Un Ángel caído (bandera `curesPoison`) se lo
 * quita al llegar a su lado (sim/behavior.ts). No afecta a los Imps ni a quien no duerme o es inmune.
 */
import { isImmune } from './abilities';
import { creatureMaxHp } from './creatureStats';
import type { Rules } from './rules';
import type { Creature, MatchState, SimEvent } from './types';

/** ¿Puede envenenarse? Las que no duermen (no tendrían cómo curarse) y las inmunes, no. */
export function canBePoisoned(rules: Rules, c: Creature): boolean {
  const def = rules.creatureDefs[c.type];
  return !!def && def.needs.sleeps && !isImmune(rules, c, 'poison');
}

export const isPoisoned = (c: Pick<Creature, 'poisonedSince'>): boolean => c.poisonedSince >= 0;

/** Envenena a la criatura (si ya lo estaba, no cambia nada: el veneno no se acumula). */
export function poisonCreature(
  state: MatchState,
  rules: Rules,
  c: Creature,
  events: SimEvent[],
): void {
  if (isPoisoned(c) || c.hp <= 0 || !canBePoisoned(rules, c)) return;
  c.poisonedSince = state.tick;
  events.push({ type: 'poisoned', playerId: c.owner, creatureId: c.id, x: c.x, y: c.y });
}

/** Le quita el veneno. `by`: id del Ángel caído que lo disipa (0 si se curó durmiendo). */
export function curePoison(c: Creature, by: number, events: SimEvent[]): void {
  if (!isPoisoned(c)) return;
  c.poisonedSince = -1;
  events.push({ type: 'poisonCured', playerId: c.owner, creatureId: c.id, by, x: c.x, y: c.y });
}

/** ¿Está acostada en su cama (durmiendo o recuperándose tras huir)? */
const inBed = (c: Creature) => c.mode === 'acting' && (c.goal === 'bed' || c.goal === 'flee');

/**
 * Cada tick: las envenenadas que ya están en la cama se curan; las demás pierden vida cada `intervalSeconds` desde que
 * se envenenaron. Las derrotadas no pierden más (su vida ya está a 0) y conservan el veneno.
 */
export function tickPoison(state: MatchState, rules: Rules, events: SimEvent[]): void {
  const { maxHpFraction, intervalSeconds } = rules.data.global.poison;
  const interval = Math.max(1, Math.round(intervalSeconds * rules.data.global.tickRate));
  for (const c of state.creatures) {
    if (!isPoisoned(c) || c.held || c.hp <= 0 || c.downedUntil > 0) continue;
    if (inBed(c)) {
      curePoison(c, 0, events);
      continue;
    }
    const elapsed = state.tick - c.poisonedSince;
    if (elapsed > 0 && elapsed % interval === 0) c.hp -= creatureMaxHp(rules, c) * maxHpFraction;
  }
}
