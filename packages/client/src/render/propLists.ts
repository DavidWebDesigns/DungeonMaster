/**
 * Las mallas animadas de los muebles de sala (gemas que laten, ruletas que giran, llamas, montones de oro), sin
 * repetir: al rehacer los muebles hay que desecharlas todas, porque no van en la lista de muebles fijos.
 */
export interface AnimatedPropLists<M> {
  readonly pulsing: readonly M[];
  readonly spinning: readonly M[];
  readonly flickering: readonly M[];
  readonly treasuryBlocks: ReadonlyArray<{ readonly mesh: M }>;
}

export function animatedPropMeshes<M>(lists: AnimatedPropLists<M>): M[] {
  return [
    ...new Set([
      ...lists.pulsing,
      ...lists.spinning,
      ...lists.flickering,
      ...lists.treasuryBlocks.map((b) => b.mesh),
    ]),
  ];
}

/**
 * Lo que hay que mirar de una sala para saber si cambiaron sus muebles: tipo, tamaño y forma (primer y último tile).
 * Si no cambia, sus muebles se quedan como están.
 */
export function roomPropKey(room: {
  readonly type: string;
  readonly tiles: readonly number[];
}): string {
  const { tiles } = room;
  return `${room.type}:${tiles.length}:${tiles[0] ?? -1}:${tiles[tiles.length - 1] ?? -1}`;
}
