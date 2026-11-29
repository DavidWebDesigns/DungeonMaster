import type { Rules } from './rules';
import type { Trap } from './types';

/** Vida máxima de una trampa: la de sus datos, multiplicada si está mejorada a nivel 2. */
export function trapMaxHp(rules: Rules, trap: Pick<Trap, 'type' | 'level'>): number {
  const base = rules.data.traps.find((d) => d.id === trap.type)?.hp ?? 0;
  return (trap.level ?? 1) >= 2 ? base * rules.data.global.trapUpgrade.hpMultiplier : base;
}
