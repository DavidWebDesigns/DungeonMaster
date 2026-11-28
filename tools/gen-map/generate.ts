/**
 * Generador de los mapas del MVP en tres tamaños (pequeño, mediano = map-4p-01, grande).
 *
 * Se diseña solo la esquina superior izquierda (slot 0) y se copia rotando 90° tres veces,
 * así las cuatro bases son exactamente equivalentes (sección 6.4 del plan).
 * Los rasgos cercanos a la base se miden desde la esquina; los que se disputan (veta compartida, anillo y mina
 * central) se miden desde el centro, así el mapa crece o encoge sin mover las bases.
 * Las cifras de este archivo son de diseño de nivel: describen dónde va cada cosa,
 * no reglas del juego. El resultado es data/mvp/maps/map-4p-01.json, que es lo que lee el juego.
 */
import type { MapBase, MapFile, Point, Rect } from '@dm/shared';

/** Tamaños de mapa: el mediano es el mapa original del MVP. */
export const MAP_SIZES = [
  { size: 48, id: 'map-4p-small', name: 'Cuatro esquinas (pequeño)' },
  { size: 64, id: 'map-4p-01', name: 'Cuatro esquinas' },
  { size: 80, id: 'map-4p-large', name: 'Cuatro esquinas (grande)' },
] as const;

const SIZE = 64;

const CH = {
  rock: '#',
  earth: '.',
  gold: 'g',
  diamond: 'D',
  claimed: 'c',
  water: 'w',
  lava: 'l',
} as const;

type Ch = (typeof CH)[keyof typeof CH];

/** Rotación de 90° en sentido horario alrededor del centro del mapa. */
export function rotatePoint(p: Point, times: number, size = SIZE): Point {
  let { x, y } = p;
  for (let i = 0; i < ((times % 4) + 4) % 4; i++) [x, y] = [size - 1 - y, x];
  return { x, y };
}

export function rotateRect(r: Rect, times: number, size = SIZE): Rect {
  const a = rotatePoint({ x: r.x, y: r.y }, times, size);
  const b = rotatePoint({ x: r.x + r.w - 1, y: r.y + r.h - 1 }, times, size);
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
}

/** Yacimiento de oro de los mapas mediano y grande: 4×4 en la diagonal de cada base hacia el centro. Desde el centro. */
export const DEPOSIT: Rect = { x: -12, y: -12, w: 4, h: 4 };

/**
 * Rasgos del cuadrante del slot 0. Se replican en los otros tres. `fromCenter` indica que x e y son desplazamientos
 * desde el centro del mapa (size / 2) en vez de coordenadas desde la esquina.
 */
const QUADRANT: Array<{
  ch: Ch;
  rect: Rect;
  fromCenter?: { x?: boolean; y?: boolean };
  /** Solo en mapas de este lado o más (el pequeño no tiene sitio). */
  minSize?: number;
}> = [
  // Base inicial 9×9, ya excavada y reclamada.
  { ch: CH.claimed, rect: { x: 2, y: 2, w: 9, h: 9 } },
  // Dos vetas cercanas: 6 + 4 = 10 tiles (6.000 de oro).
  { ch: CH.gold, rect: { x: 14, y: 4, w: 3, h: 2 } },
  { ch: CH.gold, rect: { x: 4, y: 14, w: 2, h: 2 } },
  // Veta compartida en el borde, entre esta base y la siguiente (8 tiles).
  { ch: CH.gold, rect: { x: -2, y: 3, w: 4, h: 2 }, fromCenter: { x: true } },
  // Mediano y grande: dos vetas más a media distancia (4 + 4 tiles, más allá de los 12 tiles de la base)…
  { ch: CH.gold, rect: { x: 23, y: 13, w: 2, h: 2 }, minSize: 64 },
  { ch: CH.gold, rect: { x: 13, y: 23, w: 2, h: 2 }, minSize: 64 },
  // …y un yacimiento de 4×4 en la diagonal hacia la mina central.
  { ch: CH.gold, rect: DEPOSIT, fromCenter: { x: true, y: true }, minSize: 64 },
  // Roca para dar forma a los caminos.
  { ch: CH.rock, rect: { x: 12, y: 12, w: 2, h: 2 } },
  { ch: CH.rock, rect: { x: 18, y: 14, w: 3, h: 2 } },
  { ch: CH.rock, rect: { x: -8, y: 8, w: 2, h: 4 }, fromCenter: { x: true } },
  // Decoración y obstáculos.
  { ch: CH.lava, rect: { x: 20, y: 6, w: 3, h: 2 } },
  { ch: CH.water, rect: { x: 7, y: 21, w: 2, h: 3 } },
  // Anillo de roca alrededor de la mina central, con aberturas en los lados.
  { ch: CH.rock, rect: { x: -6, y: -6, w: 3, h: 3 }, fromCenter: { x: true, y: true } },
];

/** Mina central disputada: 6×6 tiles en el centro exacto (simétrica por sí sola). Desplazamiento desde el centro. */
const CENTER_GOLD: Rect = { x: -3, y: -3, w: 6, h: 6 };

/** Veta de diamantes infinita en el corazón de la mina central: 2×2 tiles que se disputan los cuatro jugadores. */
const CENTER_DIAMOND: Rect = { x: -1, y: -1, w: 2, h: 2 };

function place(r: Rect, size: number, fromCenter: { x?: boolean; y?: boolean } = {}): Rect {
  const c = size / 2;
  return { ...r, x: fromCenter.x ? c + r.x : r.x, y: fromCenter.y ? c + r.y : r.y };
}

const BASE_0: Omit<MapBase, 'slot'> = {
  claimed: { x: 2, y: 2, w: 9, h: 9 },
  // El Corazón en la esquina y el Portal en la esquina opuesta de la base (mirando al centro del mapa): quedan a dos
  // tiles de distancia, no pegados.
  heart: { x: 3, y: 3, w: 3, h: 3 },
  rooms: [
    { type: 'treasury', rect: { x: 8, y: 2, w: 3, h: 3 } },
    { type: 'portal', rect: { x: 8, y: 8, w: 3, h: 3 } },
  ],
  imps: [
    { x: 6, y: 3 },
    { x: 3, y: 6 },
    { x: 9, y: 6 },
    { x: 6, y: 9 },
  ],
};

export function generateMap(size: number = SIZE): MapFile {
  const info = MAP_SIZES.find((m) => m.size === size);
  if (!info) throw new Error(`Tamaño de mapa sin definir: ${size}`);
  const grid: string[][] = Array.from({ length: size }, () => Array<string>(size).fill(CH.earth));
  const fill = (r: Rect, ch: string) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) grid[y]![x] = ch;
  };

  // Borde de roca indestructible.
  for (let i = 0; i < size; i++) {
    grid[0]![i] = CH.rock;
    grid[size - 1]![i] = CH.rock;
    grid[i]![0] = CH.rock;
    grid[i]![size - 1] = CH.rock;
  }

  for (let k = 0; k < 4; k++)
    for (const f of QUADRANT)
      if (size >= (f.minSize ?? 0))
        fill(rotateRect(place(f.rect, size, f.fromCenter), k, size), f.ch);
  fill(place(CENTER_GOLD, size, { x: true, y: true }), CH.gold);
  fill(place(CENTER_DIAMOND, size, { x: true, y: true }), CH.diamond);

  const bases: MapBase[] = [0, 1, 2, 3].map((slot) => ({
    slot,
    claimed: rotateRect(BASE_0.claimed, slot, size),
    heart: rotateRect(BASE_0.heart, slot, size),
    rooms: BASE_0.rooms.map((r) => ({ type: r.type, rect: rotateRect(r.rect, slot, size) })),
    imps: BASE_0.imps.map((p) => rotatePoint(p, slot, size)),
  }));

  return {
    id: info.id,
    name: info.name,
    width: size,
    height: size,
    rows: grid.map((row) => row.join('')),
    bases,
  };
}
