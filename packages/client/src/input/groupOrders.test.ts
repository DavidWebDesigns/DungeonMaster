import { describe, expect, it } from 'vitest';
import { DRAG_PX, isDrag, orderFor, pruneGroup, screenRect, unitsInRect } from './groupOrders';

describe('selección en grupo', () => {
  it('un arrastre corto es un clic; uno largo, un rectángulo', () => {
    expect(isDrag({ x: 10, y: 10 }, { x: 10 + DRAG_PX - 1, y: 10 })).toBe(false);
    expect(isDrag({ x: 10, y: 10 }, { x: 10 + DRAG_PX, y: 10 })).toBe(true);
  });

  it('el rectángulo vale arrastrando en cualquier dirección y coge las unidades de dentro', () => {
    const r = screenRect({ x: 200, y: 150 }, { x: 100, y: 50 });
    expect(r).toEqual({ left: 100, top: 50, right: 200, bottom: 150 });
    const units = [
      { id: 7, x: 150, y: 100 },
      { id: 3, x: 100, y: 50 },
      { id: 9, x: 201, y: 100 },
    ];
    expect(unitsInRect(units, r)).toEqual([3, 7]);
  });

  it('el grupo pierde a las que ya no pueden recibir órdenes', () => {
    const c = (id: number, patch = {}) => ({
      id,
      owner: 1,
      held: false,
      hp: 10,
      downedUntil: 0,
      ...patch,
    });
    const creatures = [c(1), c(2, { held: true }), c(3, { hp: 0 }), c(4, { owner: 2 }), c(5)];
    expect(pruneGroup([1, 2, 3, 4, 5, 6], creatures, 1)).toEqual([1, 5]);
  });
});

describe('órdenes al grupo', () => {
  const none = { enemy: null, structure: null, tile: null };

  it('clic derecho sobre un enemigo: atacarlo; sobre su sala: atacar la sala', () => {
    expect(orderFor([1, 2], 2, { ...none, enemy: { kind: 'imp', id: 9 } })).toEqual({
      type: 'orderAttack',
      ids: [1, 2],
      target: { kind: 'imp', id: 9 },
    });
    expect(orderFor([1], 2, { ...none, structure: 140, tile: { x: 12, y: 2 } })).toEqual({
      type: 'orderAttack',
      ids: [1],
      target: { kind: 'structure', id: 140 },
    });
    // Clic derecho sobre suelo sin enemigo: no es una orden.
    expect(orderFor([1], 2, { ...none, tile: { x: 3, y: 3 } })).toBeNull();
  });

  it('clic izquierdo sobre el suelo: moverse allí; sin grupo, nada', () => {
    expect(orderFor([4], 0, { ...none, tile: { x: 3, y: 5 } })).toEqual({
      type: 'orderMove',
      ids: [4],
      tile: { x: 3, y: 5 },
    });
    expect(orderFor([], 0, { ...none, tile: { x: 3, y: 5 } })).toBeNull();
  });
});
