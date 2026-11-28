/**
 * Puertas y muros: una puerta construida deja pasar a su dueño y bloquea a los demás; un muro (`sealed`) no deja pasar
 * a nadie. En `doorAt` un muro se guarda con el dueño en negativo (−dueño), así que `doorBlocks` lo cierra para todos.
 *
 * Puertas: una puerta construida deja pasar a su dueño y bloquea a los demás. Para que las rutas lo sepan sin buscar
 * en la lista de trampas (se pregunta por cada tile vecino de cada búsqueda), el estado guarda `doorAt`: el dueño de la
 * puerta construida que hay en cada tile (0 si no hay ninguna). `syncDoors` lo recalcula desde las trampas y sube
 * `mapVersion` si cambió, para que todo el mundo recalcule sus rutas.
 */
import type { Rules } from './rules';
import type { MatchState, PlayerId, Trap } from './types';

/** ¿Es esta trampa una puerta? */
export function isDoorTrap(rules: Rules, trap: Pick<Trap, 'type'>): boolean {
  return rules.data.traps.some((d) => d.id === trap.type && d.family === 'door');
}

/** ¿Es esta trampa un muro (puerta que no cruza nadie)? */
export function isSealedTrap(rules: Rules, trap: Pick<Trap, 'type'>): boolean {
  return rules.data.traps.some(
    (d) => d.id === trap.type && d.family === 'door' && d.sealed === true,
  );
}

/** Recalcula `state.doorAt` a partir de las trampas. Devuelve si cambió (y entonces sube `mapVersion`). */
export function syncDoors(state: MatchState, rules: Rules): boolean {
  const want = new Map<number, number>();
  for (const trap of state.traps)
    if (trap.built && isDoorTrap(rules, trap))
      want.set(trap.tile, isSealedTrap(rules, trap) ? -trap.owner : trap.owner);
  let changed = false;
  for (let i = 0; i < state.doorAt.length; i++) {
    const owner = want.get(i) ?? 0;
    if (state.doorAt[i] !== owner) {
      state.doorAt[i] = owner;
      changed = true;
    }
  }
  if (changed) state.mapVersion++;
  return changed;
}

/** ¿Hay una puerta ajena o un muro (de quien sea) que impida pisar este tile a un jugador? */
export function doorBlocks(state: MatchState, tile: number, owner: PlayerId): boolean {
  const d = state.doorAt[tile] as number;
  return d !== 0 && d !== owner;
}

/** ¿Hay en este tile una puerta o un muro **de otro jugador** (algo que sus criaturas pueden atacar)? */
export function enemyDoorAt(state: MatchState, tile: number, owner: PlayerId): boolean {
  const d = state.doorAt[tile] as number;
  return d !== 0 && Math.abs(d) !== owner;
}

/** ¿Hay un muro construido en este tile? */
export function sealedAt(state: MatchState, tile: number): boolean {
  return (state.doorAt[tile] as number) < 0;
}
