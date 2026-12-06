/** Colores del juego gris: constantes visuales del cliente (no son números de juego). */
export type RGB = readonly [number, number, number];

/** Color de cada jugador, por id (1 a 4). */
export const PLAYER_COLORS: readonly RGB[] = [
  // Tonos heráldicos, algo apagados para la penumbra.
  [0.76, 0.17, 0.14], // rojo sangre
  [0.22, 0.4, 0.8], // azul real
  [0.2, 0.62, 0.36], // verde esmeralda
  [0.84, 0.64, 0.2], // oro viejo
];

export function playerColor(id: number): RGB {
  return PLAYER_COLORS[(Math.max(1, id) - 1) % PLAYER_COLORS.length] as RGB;
}

/**
 * Piel teñida del color del jugador (los Imps): el color del jugador con algo de blanco, para que sobre la piel clara
 * del modelo se lea el tono (rojo, azul, verde u oro) sin quedar demasiado oscuro en la penumbra.
 */
export function skinTint(c: RGB): RGB {
  return [c[0] * 0.8 + 0.2, c[1] * 0.8 + 0.2, c[2] * 0.8 + 0.2];
}

/** Color de cada tipo de sala. */
export const ROOM_COLORS: Readonly<Record<string, RGB>> = {
  heart: [0.55, 0.12, 0.14],
  portal: [0.4, 0.2, 0.6],
  lair: [0.5, 0.36, 0.22],
  hatchery: [0.78, 0.7, 0.3],
  treasury: [0.7, 0.58, 0.18],
  trainingRoom: [0.55, 0.28, 0.2],
  library: [0.22, 0.34, 0.6],
  tortureChamber: [0.42, 0.18, 0.3],
  workshop: [0.36, 0.3, 0.27],
  graveyard: [0.27, 0.33, 0.31],
  temple: [0.46, 0.3, 0.52],
  casino: [0.14, 0.46, 0.3],
  combatPit: [0.5, 0.2, 0.14],
  prison: [0.26, 0.3, 0.34],
};

/** Piedra gris parda: con ella se apagan los colores de las salas. */
export const STONE: RGB = [0.36, 0.33, 0.3];

export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
