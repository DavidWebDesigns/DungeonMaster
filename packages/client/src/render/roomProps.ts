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
 * Piezas de un kit de sala de Blender, por clase (nombres de los nodos de primer nivel del .glb):
 * - `floor_*`: suelo continuo de un tile (sin girar: tablones, losas o alfombra siguen de un tile al siguiente).
 * - `edge_*`: borde de un lado del tile que da fuera de la sala (hecho mirando a +z; se gira hacia ese lado).
 * - `corner_*`: esquina exterior de la sala (hecha en la esquina +x +z; se gira hacia la suya).
 * - `wall_*`: mueble de un tile del borde, con la espalda hacia fuera de la sala (hecho de espaldas a +z).
 * - `tile_*`: mueble de un tile de dentro, girado al azar de 90 en 90 grados.
 * - `center`: una pieza en el centro de la sala (el Corazón).
 */
export interface KitPieces {
  floors: readonly string[];
  edges: readonly string[];
  corners: readonly string[];
  walls: readonly string[];
  tiles: readonly string[];
  center: boolean;
}

/** Sus piezas, por el nombre de los nodos de primer nivel del kit. */
export function kitPiecesOf(names: readonly string[]): KitPieces {
  const of = (prefix: string) => names.filter((n) => n.startsWith(prefix)).sort();
  return {
    floors: of('floor_'),
    edges: of('edge_'),
    corners: of('corner_'),
    walls: of('wall_'),
    tiles: of('tile_'),
    center: names.includes('center'),
  };
}

/** Una pieza del kit puesta en la sala: centro del tile, giro sobre el eje vertical y si crece con el nivel. */
export interface KitPlacement {
  piece: string;
  tile: number;
  x: number;
  z: number;
  /** Radianes sobre el eje vertical (`rotation.y`): 0 deja la pieza como se hizo en Blender. */
  rot: number;
  /** Los muebles crecen con el nivel; suelo, bordes y esquinas no (se solaparían con los del tile de al lado). */
  grows: boolean;
}

/** Número pseudoaleatorio fijo de un entero (siempre el mismo mueble y giro para el mismo tile). */
function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Los bits bajos de `hash` van en rachas: se usan los altos. */
const roll = (n: number) => hash(n) >>> 8;
const pick = (list: readonly string[], n: number) => list[roll(n) % list.length] ?? '';
/** Lados de un tile (dx, dz), en el orden en que un mueble del borde elige a cuál dar la espalda. */
const SIDES: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

/**
 * Dónde va cada pieza del kit en una sala: el suelo en todos los tiles, un borde en cada lado que da fuera, una
 * esquina en cada esquina exterior, los muebles de pared en los tiles del borde (de espaldas al primer lado libre, así
 * una fila de estanterías mira toda hacia dentro; con `back`, solo en los lados lejos de la cámara) y los de dentro variados y girados; con 3 variantes o más, un
 * mueble no repite el de su vecino de la izquierda ni el de arriba. Sin `wall_*`, todos los tiles
 * llevan muebles de dentro. Puro y probado: el dibujo solo instancia lo que dice.
 */
export function kitLayout(
  tiles: readonly number[],
  width: number,
  kit: KitPieces,
  /**
   * Hacia dónde queda «detrás» con la cámara de ahora (`behindStep`): los muebles de pared solo van en los lados de
   * detrás, para que los altos (estanterías, rejas) no tapen la sala; un tile del borde de delante lleva un mueble de
   * dentro. Sin él, cualquier lado vale.
   */
  back?: { dx: number; dz: number },
): KitPlacement[] {
  const set = new Set(tiles);
  const has = (t: number, dx: number, dz: number) => {
    const x = (t % width) + dx;
    return x >= 0 && x < width && set.has(t + dx + dz * width);
  };
  const out: KitPlacement[] = [];
  const chosen = new Map<number, string>();
  /** Mueble al azar; con 3 variantes o más, distinto del de su vecino de la izquierda y del de arriba. */
  const furniture = (list: readonly string[], seed: number, t: number) => {
    const base = roll(seed) % list.length;
    if (list.length >= 3) {
      const avoid = [t % width > 0 ? chosen.get(t - 1) : undefined, chosen.get(t - width)];
      for (let k = 0; k < list.length; k++) {
        const p = list[(base + k) % list.length] ?? '';
        if (!avoid.includes(p)) return p;
      }
    }
    return list[base] ?? '';
  };
  for (const t of [...tiles].sort((a, b) => a - b)) {
    const x = (t % width) + 0.5;
    const z = Math.floor(t / width) + 0.5;
    const at = (piece: string, rot: number, grows: boolean) => {
      if (piece) out.push({ piece, tile: t, x, z, rot, grows });
    };
    if (kit.floors.length > 0) at(pick(kit.floors, t), 0, false);
    const open = SIDES.filter(([dx, dz]) => !has(t, dx, dz));
    if (kit.edges.length > 0)
      for (const [dx, dz] of open)
        at(
          pick(kit.edges, t * 4 + SIDES.findIndex((s) => s[0] === dx && s[1] === dz)),
          Math.atan2(dx, dz),
          false,
        );
    if (kit.corners.length > 0)
      for (const sx of [1, -1])
        for (const sz of [1, -1])
          if (!has(t, sx, 0) && !has(t, 0, sz))
            at(pick(kit.corners, t + sx * 7 + sz * 13), Math.atan2(sx, sz) - Math.PI / 4, false);
    const side = open.find(
      ([dx, dz]) => !back || (dz === 0 && dx === back.dx) || (dx === 0 && dz === back.dz),
    );
    let piece = '';
    if (side && kit.walls.length > 0)
      at((piece = furniture(kit.walls, t * 31, t)), Math.atan2(side[0], side[1]), true);
    else if (kit.tiles.length > 0)
      at((piece = furniture(kit.tiles, t * 17, t)), ((roll(t * 5 + 1) % 4) * Math.PI) / 2, true);
    if (piece) chosen.set(t, piece);
  }
  return out;
}

/** Canal de color más claro que puede tener un mueble de kit (por encima, con la exposición del juego, brilla). */
export const KIT_MAX_DIFFUSE = 0.6;
/** Brillo propio a plena fuerza (el fuego); lo que brilla menos en Blender (brasas, runas, gema) se queda en tenue. */
export const KIT_FULL_EMISSION = 4;

/**
 * Color de un mueble de kit en el juego: el de Blender pasado a gamma (como las piezas en código), algo más oscuro y
 * con tope, para que bajo la luz de la mazmorra se vean los detalles y no un resplandor. Pura y probada.
 */
export function kitDiffuse(linear: readonly [number, number, number]): [number, number, number] {
  const g = linear.map((c) => 0.8 * Math.pow(Math.max(0, c), 1 / 2.2));
  const top = Math.max(...g);
  const k = top > KIT_MAX_DIFFUSE ? KIT_MAX_DIFFUSE / top : 1;
  return [g[0]! * k, g[1]! * k, g[2]! * k];
}

/** Brillo propio de un mueble de kit: solo el fuego brilla de verdad. Pura y probada. */
export function kitEmissive(
  linear: readonly [number, number, number],
  intensity: number,
): [number, number, number] | null {
  const f = Math.min(1, intensity / KIT_FULL_EMISSION);
  const e = linear.map((c) => Math.pow(Math.max(0, c), 1 / 2.2) * f);
  return e[0]! + e[1]! + e[2]! > 0.03 ? [e[0]!, e[1]!, e[2]!] : null;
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
