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

/** Piezas animadas de un kit de muebles de Blender: la llama titila, la gema late, la ruleta gira, el oro sube y baja. */
export type AnimatedKind = 'flame' | 'pulse' | 'spin' | 'gold';

/** Clase de animación de una malla de un kit por su nombre (`Flame`, `Pulse.001`…), o null si es fija. */
export function animatedKind(meshName: string): AnimatedKind | null {
  for (const [prefix, kind] of [
    ['Flame', 'flame'],
    ['Pulse', 'pulse'],
    ['Spin', 'spin'],
    ['Gold', 'gold'],
  ] as const)
    if (meshName.startsWith(prefix)) return kind;
  return null;
}

/**
 * Variante de mueble para un tile (`variants` = `tile_a`, `tile_b`…): se alternan en damero, para que una sala de
 * muchos tiles no repita el mismo mueble en fila. Pura y probada.
 */
export function kitVariantFor(tile: number, width: number, variants: readonly string[]): string {
  const x = tile % width;
  const z = Math.floor(tile / width);
  return variants[(x + z) % variants.length] ?? variants[0] ?? '';
}

/** Un brasero en la esquina exterior de una sala: el tile y hacia dónde se aparta del centro del tile (−1 o 1). */
export interface BrazierSpot {
  tile: number;
  sx: number;
  sz: number;
}

/** Braseros por sala, como mucho. */
export const MAX_BRAZIERS = 4;
/** Salas que no llevan braseros (ya tienen su propia luz o sus montones lo llenan todo). */
const NO_BRAZIERS = new Set(['heart', 'portal', 'treasury', 'temple']);

/**
 * Braseros de una sala: en sus esquinas exteriores (tiles a los que les falta un vecino de la sala en horizontal y otro
 * en vertical), arrimados a esa esquina para no pisar los muebles. Como mucho `MAX_BRAZIERS`, repartidos entre las
 * esquinas, en orden de tile. Puro y probado.
 */
export function brazierSpots(type: string, tiles: readonly number[], width: number): BrazierSpot[] {
  if (NO_BRAZIERS.has(type) || tiles.length < 4) return [];
  const set = new Set(tiles);
  const corners: BrazierSpot[] = [];
  for (const t of [...tiles].sort((a, b) => a - b)) {
    const x = t % width;
    const has = (dx: number, dz: number) => {
      const nx = x + dx;
      return nx >= 0 && nx < width && set.has(t + dx + dz * width);
    };
    const sx = !has(-1, 0) ? -1 : !has(1, 0) ? 1 : 0;
    const sz = !has(0, -1) ? -1 : !has(0, 1) ? 1 : 0;
    if (sx !== 0 && sz !== 0) corners.push({ tile: t, sx, sz });
  }
  if (corners.length <= MAX_BRAZIERS) return corners;
  const step = corners.length / MAX_BRAZIERS;
  return Array.from(
    { length: MAX_BRAZIERS },
    (_, k) => corners[Math.floor(k * step)] as BrazierSpot,
  );
}
