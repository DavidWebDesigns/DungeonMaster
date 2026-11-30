import { describe, expect, it } from 'vitest';
import { tileIndex } from './grid';
import { rulesOf } from './rules';
import { canClaim, claimConnected, taskPriority } from './tasks';
import { matchAtCorner0, pt, run, send } from './testUtils';
import type { MatchState, Task } from './types';
import type { DataSet } from '../data';

/** Abre un pasillo de suelo sin dueño en y = 5, de x = 11 a `x1` (la base de la esquina 0 acaba en x = 10). */
function corridor(state: MatchState, data: DataSet, x1: number): void {
  const floor = data.terrain.findIndex((t) => t.id === 'neutralFloor');
  for (let x = 11; x <= x1; x++) {
    const i = tileIndex(state, x, 5);
    state.terrain[i] = floor;
    state.owner[i] = 0;
  }
  state.mapVersion++;
}

const task = (kind: Task['kind']): Task => ({
  id: 1,
  owner: 1,
  kind,
  tile: 0,
  reservedBy: 0,
  blockedVersion: -1,
  auto: false,
});

describe('reclamar en cadena', () => {
  it('reclamar va antes que excavar a igual distancia', () => {
    expect(taskPriority(task('claim'))).toBeLessThan(taskPriority(task('dig')));
  });

  it('un tile suelto se puede marcar, pero solo se reclama cuando toca suelo propio', () => {
    const { state, data } = matchAtCorner0();
    const rules = rulesOf(data);
    corridor(state, data, 16);
    const far = tileIndex(state, 16, 5);
    expect(canClaim(state, rules, far, 1)).toBe(true);
    expect(claimConnected(state, rules, far, 1)).toBe(false);
    expect(claimConnected(state, rules, tileIndex(state, 11, 5), 1)).toBe(true);
    send(state, data, 1, { type: 'claim', tiles: [pt(16, 5)] });
    // Tick a tick: ningún tile pasa a ser del jugador sin tener ya suelo suyo pegado (en cruz).
    for (let k = 0; k < 600 && state.owner[far] !== 1; k++) {
      const before = Array.from(state.owner);
      run(state, data, 1);
      for (let i = 0; i < before.length; i++) {
        if (before[i] === 1 || state.owner[i] !== 1) continue;
        const x = i % state.width;
        const y = Math.floor(i / state.width);
        const touches = [
          [x + 1, y],
          [x - 1, y],
          [x, y + 1],
          [x, y - 1],
        ].some(([nx, ny]) => before[tileIndex(state, nx!, ny!)] === 1);
        expect(touches, `(${x}, ${y}) en el tick ${state.tick}`).toBe(true);
      }
    }
    // Y el pasillo entero acaba reclamado, en cadena desde la base.
    for (let x = 11; x <= 16; x++) expect(state.owner[tileIndex(state, x, 5)], `x ${x}`).toBe(1);
  });

  it('un Imp que termina un trabajo coge el pendiente más cercano, aunque sea menos prioritario', () => {
    const { state, data } = matchAtCorner0();
    state.imps = state.imps.filter((i) => i.owner === 1).slice(0, 1);
    const imp = state.imps[0]!;
    imp.x = 9.5;
    imp.y = 3.5;
    imp.loafUntil = 0;
    // Una excavación lejos y un refuerzo (menos prioritario) pegado al Imp.
    send(state, data, 1, { type: 'dig', tiles: [pt(11, 9)] });
    const dig = state.tasks.find((t) => t.kind === 'dig')!;
    dig.reservedBy = 0;
    imp.goal = 'none';
    imp.mode = 'idle';
    imp.taskId = 0;
    imp.path = [];
    imp.x = 9.5;
    imp.y = 3.5;
    send(state, data, 1, { type: 'reinforce', tiles: [pt(11, 3)] });
    const reinforce = state.tasks.find((t) => t.kind === 'reinforce');
    expect(reinforce).toBeDefined();
    expect(imp.taskId).toBe(reinforce!.id);
  });
});
