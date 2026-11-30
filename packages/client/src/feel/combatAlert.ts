/**
 * Aviso de combate fuera de la vista: cuando hay un combate en el que participa el jugador (sus criaturas, Imps,
 * salas, trampas o Corazón) y no se ve en pantalla, se enciende un destello rojo en el borde de la pantalla, en la
 * dirección en la que está el combate, y suena una alerta (sin repetirse a cada golpe).
 * Lógica pura (posiciones de pantalla normalizadas y segundos); `game.tsx` la pinta. No toca el estado de la partida.
 */

/** Segundos que dura el destello desde el último golpe de ese combate. */
export const FLASH_SECONDS = 2.5;
/** Dos golpes a esta distancia (en tiles) o menos son el mismo combate. */
export const SAME_FIGHT_TILES = 6;
/** Un mismo combate no vuelve a sonar hasta pasado este tiempo (ni dos combates distintos más seguidos que el global). */
export const FIGHT_SOUND_SECONDS = 12;
export const GLOBAL_SOUND_SECONDS = 3;
/** Más destellos a la vez no aportan nada. */
const MAX_FLASHES = 4;

export interface CombatFlash {
  /** Posición del combate en el mapa (tiles). */
  x: number;
  y: number;
  /** Último golpe y última vez que sonó este combate (segundos). */
  last: number;
  soundAt: number;
}

export interface CombatAlertState {
  flashes: CombatFlash[];
  lastSound: number;
}

export const initialCombatAlert = (): CombatAlertState => ({ flashes: [], lastSound: -Infinity });

/**
 * Un golpe de un combate del jugador en (x, y). `onScreen` dice si se ve en pantalla: entonces no hace falta avisar.
 * Devuelve si debe sonar la alerta.
 */
export function noteCombat(
  s: CombatAlertState,
  x: number,
  y: number,
  now: number,
  onScreen: boolean,
): boolean {
  if (onScreen) return false;
  let f = s.flashes.find((k) => Math.hypot(k.x - x, k.y - y) <= SAME_FIGHT_TILES);
  if (!f) {
    if (s.flashes.length >= MAX_FLASHES) {
      // Sustituye al más viejo.
      s.flashes.sort((a, b) => a.last - b.last);
      s.flashes.shift();
    }
    f = { x, y, last: now, soundAt: -Infinity };
    s.flashes.push(f);
  }
  f.x = x;
  f.y = y;
  f.last = now;
  if (now - f.soundAt < FIGHT_SOUND_SECONDS || now - s.lastSound < GLOBAL_SOUND_SECONDS)
    return false;
  f.soundAt = now;
  s.lastSound = now;
  return true;
}

/** Retira los destellos ya apagados. */
export function pruneCombat(s: CombatAlertState, now: number): void {
  s.flashes = s.flashes.filter((f) => now - f.last < FLASH_SECONDS);
}

/** Intensidad del destello (0 a 1): late y se apaga en `FLASH_SECONDS` desde el último golpe. */
export function flashIntensity(f: CombatFlash, now: number): number {
  const age = now - f.last;
  if (age >= FLASH_SECONDS || age < 0) return 0;
  const fade = 1 - age / FLASH_SECONDS;
  const pulse = 0.65 + 0.35 * Math.cos(age * Math.PI * 2 * 1.5);
  return fade * pulse;
}

/**
 * Dónde va el destello en el borde: dada la posición de pantalla normalizada del combate (-1 a 1 en cada eje, +y
 * hacia arriba, puede estar fuera), el punto del borde en esa dirección desde el centro, en fracciones de la pantalla
 * (0 a 1, +y hacia abajo), y el ángulo en grados (0 = derecha, 90 = abajo) para orientar el brillo.
 */
export function edgePoint(nx: number, ny: number): { left: number; top: number; angle: number } {
  const len = Math.max(Math.abs(nx), Math.abs(ny));
  const ex = len > 0 ? nx / len : 0;
  const ey = len > 0 ? ny / len : -1;
  return {
    left: (ex + 1) / 2,
    top: (1 - ey) / 2,
    angle: (Math.atan2(-ey, ex) * 180) / Math.PI,
  };
}

/** ¿Está el punto de pantalla normalizado dentro de la vista (con un margen para lo que asoma por el borde)? */
export const isOnScreen = (nx: number, ny: number, margin = 0.92): boolean =>
  Math.abs(nx) <= margin && Math.abs(ny) <= margin;
