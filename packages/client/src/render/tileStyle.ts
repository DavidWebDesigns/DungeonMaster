/**
 * Cómo se ve cada tile: altura del bloque y color. Función pura del estado de la simulación.
 * El tile se dibuja como un cubo estirado: muros altos, suelos casi planos.
 */
import { apparentTerrain, rulesOf, type DataSet, type MatchState, type TaskKind } from '@dm/shared';
import { mix, playerColor, ROOM_COLORS, STONE, type RGB } from './palette';
import { WALL_GROWTH } from './scale';

/** Qué textura lleva el tile: roca en bruto, tierra en terrones, losas de piedra, tierra suelta o liso (agua, lava). */
export type Surface =
  'rough' | 'earth' | 'brick' | 'dirt' | 'plain' | 'vein' | 'crystal' | 'obsidian';

export interface TileStyle {
  height: number;
  color: RGB;
  surface: Surface;
  /** Color de los ladrillos de esquina del dueño en el suelo reclamado (ya oscurecido por la niebla), o null. */
  mark: RGB | null;
  /** Brillo de las vetas (obsidiana): 1 a la vista, menos en la niebla recordada; 0 o ausente, sin brillo. */
  glow?: number;
}

/** Altura de un muro (un 40 % más alto que el tile de 1 de lado del principio). */
const WALL = WALL_GROWTH;

type BaseStyle = Omit<TileStyle, 'mark'>;

// Los colores de los tiles con textura van algo más claros: la textura (gris, media ~0,75) los oscurece.
const BASE: Readonly<Record<string, BaseStyle>> = {
  // Paleta de mazmorra gótica: roca casi negra, tierra parda apagada, piedra gris y fría.
  // La roca que no se excava es obsidiana: vidrio negro violáceo con vetas que brillan en morado.
  solidRock: { height: 1.6 * WALL_GROWTH, color: [0.24, 0.2, 0.31], surface: 'obsidian' },
  earth: { height: WALL, color: [0.48, 0.36, 0.27], surface: 'earth' },
  reinforcedWall: { height: WALL, color: [0.44, 0.44, 0.47], surface: 'brick' },
  // Nivel 2: más oscuro y un poco más alto, para distinguirlo a simple vista.
  reinforcedWall2: { height: 1.15 * WALL_GROWTH, color: [0.28, 0.29, 0.36], surface: 'brick' },
  goldVein: { height: WALL, color: [0.95, 0.72, 0.2], surface: 'vein' },
  diamondVein: { height: WALL, color: [0.6, 1, 1], surface: 'crystal' },
  neutralFloor: { height: 0.08, color: [0.36, 0.31, 0.27], surface: 'dirt' },
  claimedFloor: { height: 0.1, color: [0.52, 0.48, 0.44], surface: 'brick' },
  water: { height: 0.05, color: [0.2, 0.46, 0.9], surface: 'plain' },
  lava: { height: 0.05, color: [1, 0.5, 0.14], surface: 'plain' },
};

const FALLBACK: BaseStyle = { height: 0.1, color: [1, 0, 1], surface: 'plain' };
/** Altura del suelo de las salas (los modelos .glb de sala se apoyan encima). */
export const ROOM_HEIGHT = 0.16;

/** Tinte de las marcas del jugador sobre un tile con tarea pendiente. */
const MARK: Readonly<Record<TaskKind, { color: RGB; amount: number }>> = {
  dig: { color: [1, 0.92, 0.45], amount: 0.42 },
  reinforce: { color: [0.45, 0.65, 1], amount: 0.42 },
  claim: { color: [1, 1, 1], amount: 0.3 },
  buildTrap: { color: [1, 0.55, 0.25], amount: 0.4 },
  // Llevar cuerpos no tiñe el tile.
  rescue: { color: [1, 1, 1], amount: 0 },
  bury: { color: [1, 1, 1], amount: 0 },
  repairTrap: { color: [0.5, 1, 0.6], amount: 0.35 },
};

/** Cuánto se oscurece un tile según la niebla de guerra. */
export const FOG = { visible: 1, remembered: 0.5, unseen: 0.07 } as const;

export function styleForTile(
  state: MatchState,
  data: DataSet,
  tile: number,
  marked: TaskKind | undefined,
  /** 1 = a la vista; menos = en la niebla. */
  fog = 1,
): TileStyle {
  // Un pozo de agua o lava sin descubrir se dibuja como la tierra que parece.
  const def = data.terrain[apparentTerrain(state, rulesOf(data), tile)];
  const base = (def && BASE[def.id]) || FALLBACK;
  let height = base.height;
  let color = base.color;
  let surface = base.surface;
  let mark: RGB | null = null;

  const owner = state.owner[tile] as number;
  const roomId = state.roomAt[tile] as number;
  if (roomId) {
    const room = state.rooms.find((r) => r.id === roomId);
    if (room) {
      height = ROOM_HEIGHT;
      surface = 'brick';
      // Color de la sala, apagado con piedra para que no chille en la penumbra, y un toque del dueño.
      color = mix(
        mix(ROOM_COLORS[room.type] ?? FALLBACK.color, STONE, 0.3),
        playerColor(room.owner),
        0.2,
      );
      // Dos salas del mismo tipo pegadas no tienen borde: se distinguen por un ligero cambio de tono según su id.
      if (room.id % 2 === 0) color = mix(color, [1, 1, 1], 0.12);
    }
  } else if (owner !== 0) {
    // Suelo reclamado: losas con un tinte muy leve y los ladrillos de las esquinas del color del dueño. Muro
    // reforzado: tinte.
    color = mix(color, playerColor(owner), def?.walkable ? 0.07 : 0.2);
    if (def?.walkable) mark = playerColor(owner);
  }
  if (marked) color = mix(color, MARK[marked].color, MARK[marked].amount);
  // En la niebla nunca vista, la obsidiana no brilla (su brillo delataría la forma del mapa): roca sin más.
  if (surface === 'obsidian' && fog < FOG.remembered) surface = 'rough';
  const glow = surface === 'obsidian' ? fog : 0;
  if (fog < 1) {
    color = [color[0] * fog, color[1] * fog, color[2] * fog];
    if (mark) mark = [mark[0] * fog, mark[1] * fog, mark[2] * fog];
  }
  return glow > 0 ? { height, color, surface, mark, glow } : { height, color, surface, mark };
}
