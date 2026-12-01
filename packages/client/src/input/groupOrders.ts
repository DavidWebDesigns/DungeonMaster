/**
 * Selección en grupo y órdenes (lógica pura): arrastrar con el clic derecho dibuja un rectángulo que selecciona las
 * criaturas propias de dentro; con un grupo seleccionado, el clic izquierdo en el suelo las manda allí y el clic
 * derecho sobre un enemigo (criatura, Imp o su sala, Corazón, puerta o trampa a la vista) las manda a atacarlo.
 */
import type { Command } from '@dm/shared';

/** Píxeles que hay que mover el ratón con el botón pulsado para que cuente como arrastre y no como clic. */
export const DRAG_PX = 8;

export interface Px {
  x: number;
  y: number;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** ¿Se movió lo bastante para ser un arrastre? */
export function isDrag(a: Px, b: Px): boolean {
  return Math.hypot(b.x - a.x, b.y - a.y) >= DRAG_PX;
}

/** Rectángulo entre dos esquinas cualesquiera. */
export function screenRect(a: Px, b: Px): ScreenRect {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y),
  };
}

/** Ids de las unidades cuyo punto en pantalla cae dentro del rectángulo (en orden de id). */
export function unitsInRect(units: ReadonlyArray<{ id: number } & Px>, r: ScreenRect): number[] {
  return units
    .filter((u) => u.x >= r.left && u.x <= r.right && u.y >= r.top && u.y <= r.bottom)
    .map((u) => u.id)
    .sort((a, b) => a - b);
}

/** Lo que hay bajo el cursor al dar una orden. */
export interface OrderTarget {
  /** Criatura o Imp enemigo visible. */
  enemy: { kind: 'creature' | 'imp'; id: number } | null;
  /** Tile de una estructura enemiga atacable y visible (sala, Corazón, puerta, trampa revelada). */
  structure: number | null;
  /** Tile de suelo bajo el cursor. */
  tile: { x: number; y: number } | null;
}

/** Las dos órdenes de grupo. */
export type GroupOrder = Extract<Command, { type: 'orderMove' | 'orderAttack' }>;

/**
 * Orden para el grupo según el botón: derecho sobre un enemigo (o su estructura) = atacar; izquierdo sobre un tile =
 * mover. Sin grupo, o sin objetivo que encaje, nada.
 */
export function orderFor(
  group: readonly number[],
  button: 0 | 2,
  at: OrderTarget,
): GroupOrder | null {
  if (group.length === 0) return null;
  const ids = [...group];
  if (button === 2) {
    if (at.enemy) return { type: 'orderAttack', ids, target: { ...at.enemy } };
    if (at.structure !== null)
      return { type: 'orderAttack', ids, target: { kind: 'structure', id: at.structure } };
    return null;
  }
  return at.tile ? { type: 'orderMove', ids, tile: { ...at.tile } } : null;
}

/** El grupo sin las que ya no pueden recibir órdenes (muertas, en la mano, derrotadas o ajenas). */
export function pruneGroup(
  group: readonly number[],
  creatures: ReadonlyArray<{
    id: number;
    owner: number;
    held: boolean;
    hp: number;
    downedUntil: number;
  }>,
  me: number,
): number[] {
  const ok = new Set(
    creatures
      .filter((c) => c.owner === me && !c.held && c.hp > 0 && c.downedUntil <= 0)
      .map((c) => c.id),
  );
  return group.filter((id) => ok.has(id));
}
