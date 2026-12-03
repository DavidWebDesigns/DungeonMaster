/**
 * Proporciones del dibujo. Un tile mide 1 unidad. Los tiles se veían pequeños junto a los personajes, así que los
 * personajes (Imps y criaturas, con sus barras, iconos y sombras) se dibujan a `UNIT_SCALE` de su tamaño base y la
 * cámara se acerca esa misma proporción (ver `ISO` en cameraMath): en pantalla los personajes miden lo mismo que antes
 * y los tiles un 238 % más de lado (un 30 %, otro 25 %, otro 20 %, otro 10 %, otro 25 %, otro 9,5 %, que es un 20 % más de
 * área, y otro 15 %).
 */

/** Cuántas veces más grande se ve un tile respecto a los personajes (1,3 × 1,25 × 1,2 × 1,1 × 1,25 × √1,2 × 1,15 ≈ 3,38). */
export const TILE_GROWTH = 1.3 * 1.25 * 1.2 * 1.1 * 1.25 * Math.sqrt(1.2) * 1.15;
/** Cuánto más altos son los muros (y las puertas y muros construidos) que al principio: un 40 %. */
export const WALL_GROWTH = 1.4;
/** Cuánto más grandes se dibujan los personajes respecto a los tiles: el doble el 2-12-2026 y otra vez el doble el 3-12. */
export const CHARACTER_GROWTH = 4;
/** Escala de todo lo que es un personaje (no un tile). */
export const UNIT_SCALE = CHARACTER_GROWTH / TILE_GROWTH;

export const IMP_RADIUS = 0.11 * UNIT_SCALE;
export const IMP_HEIGHT = 0.5 * UNIT_SCALE;
/** Cuántas veces cabe el ancho de un Imp en el lado de un tile. */
export const TILE_TO_IMP_WIDTH = 1 / (2 * IMP_RADIUS);
