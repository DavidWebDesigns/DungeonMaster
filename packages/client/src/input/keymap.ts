import type { DataSet } from '@dm/shared';
import type { Tool } from './inputModel';

export type KeyAction =
  | { type: 'tool'; tool: Tool }
  | { type: 'rotate'; step: 1 | -1 }
  | { type: 'center' }
  | { type: 'cancel' }
  | { type: 'slap' }
  | { type: 'cancelRally' }
  | { type: 'pause' }
  | { type: 'mute' }
  | { type: 'cycleCreature'; step: 1 | -1 }
  | { type: 'debug'; what: 'resources' | 'reveal' }
  | { type: 'speed'; step: 1 | -1 };

/**
 * Atajos (docs/PLAN.md 10.2): 1 a 9 y 0 construyen salas, G H J K L N colocan trampas y O I , . - las puertas y muros,
 * Q Y E R T lanzan los hechizos (Y es la Llamada a las armas y, con una en marcha, la cancela), Espacio centra en el
 * Corazón. Tab salta a la siguiente criatura propia. M silencia o activa el sonido. P pausa y [ ] cambian la velocidad
 * (solo en partidas locales). F refuerza (nivel 1), V mejora un muro a nivel 2, C reclama, U deshace marcas, Supr vende,
 * Esc vuelve a excavar, B abofetea a la criatura bajo el cursor, Z y X giran la cámara.
 * **W A S D no llevan ningún atajo**: mueven la cámara (con las flechas) y no pasan por aquí.
 */
/** Teclas de los hechizos, en el orden de spells.json. Sin W, que mueve la cámara. */
export const SPELL_KEYS = ['Q', 'Y', 'E', 'R', 'T'] as const;

/** Teclas que mueven la cámara: ningún atajo puede usarlas. */
export const CAMERA_KEYS = ['W', 'A', 'S', 'D'] as const;

/** Teclas de las trampas, en el orden de traps.json (las salas usan 1 a 9). */
export const TRAP_KEYS = ['G', 'H', 'J', 'K', 'L', 'N'] as const;

/** Etiqueta de la tecla de la sala número `index` (0 = la primera construible): 1 a 9. */
export const roomHotkey = (index: number): string =>
  index < 9 ? String(index + 1) : index === 9 ? '0' : '';

/** Teclas de las puertas, en el orden de traps.json (básica, reforzada y los tres muros). */
export const DOOR_KEYS = ['O', 'I', ',', '.', '-'] as const;

/** Etiqueta de la tecla de la puerta número `index`. */
export const doorHotkey = (index: number): string => DOOR_KEYS[index] ?? '';

/** Etiqueta de la tecla de la trampa número `index`. */
export const trapHotkey = (index: number): string => TRAP_KEYS[index] ?? '';

export function keyAction(
  key: string,
  data: DataSet,
  /** Si hay una Llamada a las armas en marcha (su tecla la cancela en vez de elegirla). */
  ctx: { rallyActive?: boolean } = {},
): KeyAction | null {
  const buildable = data.rooms.filter((r) => r.buildable);
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (/^[0-9]$/.test(k)) {
    // 1 a 9 y 0 (la décima): las salas construibles, en el orden de los datos.
    const room = buildable[k === '0' ? 9 : Number(k) - 1];
    return room ? { type: 'tool', tool: { kind: 'build', room: room.id } } : null;
  }
  const trapIndex = TRAP_KEYS.findIndex((t) => t.toLowerCase() === k);
  if (trapIndex >= 0) {
    const trap = data.traps.filter((t) => t.family !== 'door')[trapIndex];
    return trap ? { type: 'tool', tool: { kind: 'trap', trap: trap.id } } : null;
  }
  const spellIndex = SPELL_KEYS.findIndex((s) => s.toLowerCase() === k);
  if (spellIndex >= 0) {
    const spell = data.spells[spellIndex];
    if (!spell) return null;
    if (spell.effect.type === 'rallyPoint' && ctx.rallyActive) return { type: 'cancelRally' };
    return { type: 'tool', tool: { kind: 'spell', spell: spell.id } };
  }
  const doorIndex = DOOR_KEYS.findIndex((d) => d.toLowerCase() === k);
  if (doorIndex >= 0) {
    const door = data.traps.filter((t) => t.family === 'door')[doorIndex];
    return door ? { type: 'tool', tool: { kind: 'trap', trap: door.id } } : null;
  }
  switch (k) {
    case 'f':
      return { type: 'tool', tool: { kind: 'reinforce' } };
    case 'v':
      return { type: 'tool', tool: { kind: 'reinforce', level: 2 } };
    case 'c':
      return { type: 'tool', tool: { kind: 'claim' } };
    case 'u':
      return { type: 'tool', tool: { kind: 'cancelDig' } };
    case 'Delete':
      return { type: 'tool', tool: { kind: 'sell' } };
    case 'b':
      return { type: 'slap' };
    case 'Escape':
      return { type: 'cancel' };
    case 'z':
      return { type: 'rotate', step: -1 };
    case 'x':
      return { type: 'rotate', step: 1 };
    case ' ':
      return { type: 'center' };
    // Solo en partidas locales (PvE): pausa y velocidad. En red el juego las ignora.
    case 'p':
      return { type: 'pause' };
    case 'm':
      return { type: 'mute' };
    case 'Tab':
      return { type: 'cycleCreature', step: 1 };
    // Trampas de pruebas (solo partidas locales): F9 recursos, F10 ver todo el mapa.
    case 'F9':
      return { type: 'debug', what: 'resources' };
    case 'F10':
      return { type: 'debug', what: 'reveal' };
    case ']':
      return { type: 'speed', step: 1 };
    case '[':
      return { type: 'speed', step: -1 };
    default:
      return null;
  }
}
