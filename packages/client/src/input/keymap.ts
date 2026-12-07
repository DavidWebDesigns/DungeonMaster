import type { DataSet } from '@dm/shared';
import type { Tool } from './inputModel';

export type KeyAction =
  | { type: 'tool'; tool: Tool }
  | { type: 'menu'; menu: Menu | null }
  | { type: 'rotate'; step: 1 | -1 }
  | { type: 'center' }
  | { type: 'cancel' }
  | { type: 'slap' }
  | { type: 'cancelRally' }
  | { type: 'pause' }
  | { type: 'mute' }
  | { type: 'cycleCreature'; step: 1 | -1 }
  | { type: 'debug'; what: 'resources' | 'reveal' }
  | { type: 'speed'; step: 1 | -1 }
  | { type: 'dock'; dock: 'minimap' | 'list' | 'help' };

/**
 * Menús de la barra de abajo. Tres categorías con su tecla (Q construir, E hechizos, R órdenes); Construir se abre en
 * tres grupos (salas, trampas y estructuras). Dentro de cualquier menú, las mismas teclas 1 a 9 y 0 eligen la opción.
 */
export type Menu = 'build' | 'rooms' | 'traps' | 'structures' | 'spells' | 'orders';

/** Teclas de las categorías. Ninguna es W A S D. */
export const CATEGORY_KEYS = { build: 'Q', spells: 'E', orders: 'R' } as const;

/** Grupos de Construir, en el orden de sus teclas (1, 2, 3). */
export const BUILD_GROUPS = ['rooms', 'traps', 'structures'] as const;

/** Teclas de las opciones dentro de un menú: 1 a 9, 0 (la décima) y - (la undécima: el Foso de combate). */
export const SLOT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='] as const;

/** Etiqueta de la tecla de la opción número `index` de un menú. */
export const slotKey = (index: number): string => SLOT_KEYS[index] ?? '';

/** Teclas que mueven la cámara: ningún atajo puede usarlas. */
export const CAMERA_KEYS = ['W', 'A', 'S', 'D'] as const;

/** Órdenes a los Imps, en el orden del menú R. */
export const ORDER_TOOLS: readonly Tool[] = [
  { kind: 'dig' },
  { kind: 'claim' },
  { kind: 'cancelDig' },
  { kind: 'sell' },
  { kind: 'upgradeTrap' },
  { kind: 'grab' },
];

/** Menú al que se vuelve desde `menu` con Esc (los grupos de Construir vuelven a Construir). */
export const parentMenu = (menu: Menu): Menu | null =>
  menu === 'rooms' || menu === 'traps' || menu === 'structures' ? 'build' : null;

/** Lo que hay en cada menú, por orden de tecla: herramientas o, en Construir, sus grupos. */
export function menuEntries(menu: Menu, data: DataSet): Array<Tool | { kind: 'menu'; menu: Menu }> {
  switch (menu) {
    case 'build':
      return BUILD_GROUPS.map((g) => ({ kind: 'menu' as const, menu: g }));
    case 'rooms':
      return data.rooms.filter((r) => r.buildable).map((r) => ({ kind: 'build', room: r.id }));
    case 'traps':
      return data.traps
        .filter((t) => t.family !== 'door')
        .map((t) => ({ kind: 'trap', trap: t.id }));
    case 'structures':
      // Reforzar muros (nivel 1 y 2) y después las puertas y los muros que se construyen.
      return [
        { kind: 'reinforce' },
        { kind: 'reinforce', level: 2 },
        ...data.traps
          .filter((t) => t.family === 'door')
          .map((t): Tool => ({ kind: 'trap', trap: t.id })),
      ];
    case 'spells':
      return data.spells.map((sp) => ({ kind: 'spell', spell: sp.id }));
    case 'orders':
      return [...ORDER_TOOLS];
  }
}

/** Menú en el que está una herramienta (para marcar su categoría en la barra). */
export function menuOfTool(tool: Tool, data: DataSet): Menu {
  switch (tool.kind) {
    case 'build':
      return 'rooms';
    case 'trap':
      return data.traps.find((t) => t.id === tool.trap)?.family === 'door' ? 'structures' : 'traps';
    case 'reinforce':
      return 'structures';
    case 'spell':
      return 'spells';
    default:
      return 'orders';
  }
}

/**
 * Atajos (docs/PLAN.md 10.2). Q abre Construir (1 salas, 2 trampas, 3 estructuras), E los hechizos y R las órdenes;
 * dentro de un menú, 1 a 9 y 0 eligen la opción. Q dentro de un grupo de Construir vuelve a Construir; la tecla de una
 * categoría abierta la cierra. Y cancela una Llamada a las armas en marcha. Además, siempre: F refuerza (nivel 1),
 * V mejora un muro a nivel 2, C reclama, U deshace marcas, Supr vende, Esc vuelve a excavar (o retrocede un menú),
 * B abofetea a la criatura bajo el cursor, Z y X giran la cámara, Espacio centra en el Corazón, Tab salta a la
 * siguiente criatura propia, M silencia, P pausa y [ ] cambian la velocidad (solo en partidas locales). N, L y H
 * pliegan o despliegan el minimapa, la lista de la derecha y los atajos.
 * **W A S D no llevan ningún atajo**: mueven la cámara (con las flechas) y no pasan por aquí.
 */
export function keyAction(
  key: string,
  data: DataSet,
  ctx: {
    /** Si hay una Llamada a las armas en marcha (su opción la cancela en vez de elegirla). */
    rallyActive?: boolean;
    /** Menú abierto en la barra de abajo (null o sin dar: ninguno). */
    menu?: Menu | null;
  } = {},
): KeyAction | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  const menu = ctx.menu ?? null;
  if (/^[0-9=-]$/.test(k)) {
    if (!menu) return null;
    const entry = menuEntries(menu, data)[SLOT_KEYS.indexOf(k as (typeof SLOT_KEYS)[number])];
    if (!entry) return null;
    if (entry.kind === 'menu') return { type: 'menu', menu: entry.menu };
    if (entry.kind === 'spell' && ctx.rallyActive) {
      const spell = data.spells.find((sp) => sp.id === entry.spell);
      if (spell?.effect.type === 'rallyPoint') return { type: 'cancelRally' };
    }
    return { type: 'tool', tool: entry };
  }
  if (k === CATEGORY_KEYS.build.toLowerCase())
    // Desde un grupo de Construir se vuelve a Construir; con Construir abierto se cierra.
    return { type: 'menu', menu: menu === 'build' ? null : 'build' };
  if (k === CATEGORY_KEYS.spells.toLowerCase())
    return { type: 'menu', menu: menu === 'spells' ? null : 'spells' };
  if (k === CATEGORY_KEYS.orders.toLowerCase())
    return { type: 'menu', menu: menu === 'orders' ? null : 'orders' };
  if (k === 'y') return ctx.rallyActive ? { type: 'cancelRally' } : null;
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
    // Paneles plegables de los bordes: N minimapa, L lista de criaturas e Imps, H atajos.
    case 'n':
      return { type: 'dock', dock: 'minimap' };
    case 'l':
      return { type: 'dock', dock: 'list' };
    case 'h':
      return { type: 'dock', dock: 'help' };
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
