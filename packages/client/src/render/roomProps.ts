import { treasuryCapacity, rulesOf, type DataSet, type MatchState, type Room } from '@dm/shared';

/** Cuánto está llena la Tesorería del dueño (0 a 1); los montones de oro suben con esto. */
export function treasuryFill(state: MatchState, data: DataSet, room: Room): number {
  const player = state.players.find((p) => p.id === room.owner);
  if (!player) return 0;
  const cap = treasuryCapacity(state, rulesOf(data), room.owner);
  return cap > 0 ? Math.min(1, player.gold / cap) : 0;
}

/** Cómo se ve una sala según su nivel: sus accesorios crecen poco a poco. */
export interface RoomLook {
  level: number;
  /** 1 (nivel bajo) a 4 (nivel máximo). */
  tier: 1 | 2 | 3 | 4;
  /** Escala horizontal de los accesorios de cada tile (1 = como en el nivel 1). */
  girth: number;
  /** Escala vertical de los accesorios. */
  height: number;
}

/**
 * Tamaño de los accesorios de una sala por su nivel (su número de tiles, de 1 a `maxLevel`). El nivel 1 es el aspecto
 * de siempre; a medida que sube, los accesorios engordan y se alargan. Sin torre ni piezas encima: solo crecen. Puro y
 * probado: el dibujo solo lo aplica.
 */
export function roomLook(level: number, maxLevel = 10): RoomLook {
  const max = Math.max(2, maxLevel);
  const lv = Math.max(1, Math.min(max, Math.round(level)));
  const p = (lv - 1) / (max - 1);
  const tier = lv >= max ? 4 : lv >= Math.ceil(0.7 * max) ? 3 : lv >= Math.ceil(0.4 * max) ? 2 : 1;
  return { level: lv, tier, girth: 1 + 0.2 * p, height: 1 + 0.35 * p };
}
