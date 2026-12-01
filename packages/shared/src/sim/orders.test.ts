import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { tileIndex } from './grid';
import { duel, pt, run, send, spawn } from './testUtils';

/** Dos goblins propios en la base de la esquina 0 (suelo libre en x 2..10). */
function squad() {
  const { state, data } = duel();
  const a = spawn(state, data, 1, 'goblin', 4.5, 8.5, { mood: 50 });
  const b = spawn(state, data, 1, 'goblin', 5.5, 8.5, { mood: 50 });
  return { state, data, a, b };
}

describe('órdenes de grupo', () => {
  it('mover: van al tile, lo defienden holdSeconds y luego vuelven a lo suyo', () => {
    const { state, data, a, b } = squad();
    const res = send(state, data, 1, { type: 'orderMove', ids: [a.id, b.id], tile: pt(9, 3) });
    expect(res.ok).toBe(true);
    const tile = tileIndex(state, 9, 3);
    expect(a.orderTile).toBe(tile);
    run(state, data, 120);
    for (const c of [a, b]) {
      expect(c.goal).toBe('order');
      expect(Math.hypot(c.x - 9.5, c.y - 3.5)).toBeLessThan(1.5);
      expect(c.orderUntil).toBeGreaterThan(state.tick);
    }
    // Pasado el tiempo de guardia, la orden se acaba sola.
    run(state, data, data.global.orders.holdSeconds * data.global.tickRate + 10);
    expect(a.orderTile).toBe(-1);
    expect(a.goal).not.toBe('order');
  });

  it('mover a un muro o con criaturas ajenas no vale', () => {
    const { state, data, a } = squad();
    const enemy = spawn(state, data, 2, 'goblin', 6.5, 6.5);
    expect(
      applyCommand(state, data, 1, { type: 'orderMove', ids: [a.id], tile: pt(0, 0) }),
    ).toEqual({ ok: false, error: 'INVALID_TARGET' });
    expect(
      applyCommand(state, data, 1, { type: 'orderMove', ids: [enemy.id], tile: pt(5, 5) }),
    ).toEqual({ ok: false, error: 'INVALID_TARGET' });
    // Mezcladas: solo obedecen las propias.
    send(state, data, 1, { type: 'orderMove', ids: [a.id, enemy.id], tile: pt(5, 5) });
    expect(a.orderTile).toBe(tileIndex(state, 5, 5));
    expect(enemy.orderTile ?? -1).toBe(-1);
  });

  it('cogerla con la mano le quita la orden', () => {
    const { state, data, a } = squad();
    send(state, data, 1, { type: 'orderMove', ids: [a.id], tile: pt(9, 3) });
    send(state, data, 1, { type: 'pickUp', id: a.id });
    expect(a.orderTile).toBe(-1);
  });

  it('atacar: van a por el enemigo visible marcado', () => {
    const { state, data, a, b } = squad();
    const enemy = spawn(state, data, 2, 'goblin', 8.5, 4.5);
    enemy.hp = 1e6;
    const res = send(state, data, 1, {
      type: 'orderAttack',
      ids: [a.id, b.id],
      target: { kind: 'creature', id: enemy.id },
    });
    expect(res.ok).toBe(true);
    expect(a.assaultKind).toBe('creature');
    expect(a.assaultId).toBe(enemy.id);
    const hp = enemy.hp;
    run(state, data, 100);
    expect(enemy.hp).toBeLessThan(hp);
  });

  it('atacar algo que el jugador no ve (o propio) no vale', () => {
    const { state, data, a } = squad();
    const far = spawn(state, data, 2, 'goblin', 55.5, 55.5);
    const own = spawn(state, data, 1, 'goblin', 6.5, 6.5);
    for (const id of [far.id, own.id])
      expect(
        applyCommand(state, data, 1, {
          type: 'orderAttack',
          ids: [a.id],
          target: { kind: 'creature', id },
        }),
      ).toEqual({ ok: false, error: 'INVALID_TARGET' });
  });
});
