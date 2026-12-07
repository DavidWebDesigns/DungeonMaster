/** Controles del juego: los atajos de teclado (panel de abajo y Ajustes › Controles) y los gestos del modo teléfono. */

/** Atajos de teclado (tecla, qué hace). */
export const SHORTCUTS: ReadonlyArray<readonly [string, string]> = [
  ['Q', 'Construir'],
  ['E', 'Hechizos'],
  ['R', 'Órdenes'],
  ['1–0', 'Elegir opción'],
  ['Esc', 'Volver a excavar'],
  ['WASD', 'Mover la cámara'],
  ['Rueda', 'Zoom'],
  ['Z X', 'Girar la cámara'],
  ['Espacio', 'Ir al Corazón'],
  ['Tab', 'Siguiente criatura'],
  ['B', 'Bofetada'],
  ['Clic dcho.', 'Seleccionar o soltar'],
  ['Mayús+1…5', 'Guardar grupo'],
  ['N', 'Minimapa'],
  ['L', 'Lista'],
  ['H', 'Atajos'],
  ['P', 'Pausa'],
  ['M', 'Sonido'],
];

/** Gestos con los dedos en modo teléfono (gesto, qué hace). */
export const TOUCH_GESTURES: ReadonlyArray<readonly [string, string]> = [
  ['Tocar', 'Excavar, construir o abofetear'],
  ['Arrastrar', 'Marcar una zona'],
  ['Mantener', 'Coger una criatura o soltarla'],
  ['Dos dedos', 'Mover la cámara y hacer zoom'],
  ['Botones ⟲ ⟳', 'Girar la cámara'],
  ['Al poseer', 'Cruceta para andar, botones para golpear'],
];
