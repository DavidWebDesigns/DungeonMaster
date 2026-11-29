import { describe, expect, it } from 'vitest';
import { applyCommand } from './applyCommand';
import { getTask, taskPriority } from './tasks';
import { matchAtCorner0, pt, run, send } from './testUtils';
import type { Task } from './types';

const task = (kind: Task['kind'], auto = false): Task => ({
  id: 1,
  owner: 1,
  kind,
  tile: 0,
  reservedBy: 0,
  blockedVersion: -1,
  auto,
});

describe('prioridad de los Imps', () => {
  it('recoger cuerpos (cadáveres y criaturas derrotadas) va antes que excavar, reclamar o reforzar', () => {
    expect(taskPriority(task('bury'))).toBe(taskPriority(task('rescue')));
    for (const k of ['dig', 'claim', 'buildTrap', 'repairTrap', 'reinforce'] as const)
      expect(taskPriority(task('bury')), k).toBeLessThan(taskPriority(task(k)));
    expect(taskPriority(task('claim', true))).toBeGreaterThan(taskPriority(task('reinforce')));
  });

  it('la bofetada hace que un Imp que trabaja deje su tarea por la de más prioridad más cercana', () => {
    const { state, data } = matchAtCorner0();
    state.imps = state.imps.filter((i) => i.owner === 1).slice(0, 1);
    const imp = state.imps[0]!;
    // Una excavación para empezar...
    send(state, data, 1, { type: 'dig', tiles: [pt(11, 4)] });
    run(state, data, 5);
    expect(imp.goal).toBe('task');
    const digId = imp.taskId;
    // ...y aparece una tarea de reclamar (menos prioritaria) y otra de excavar más cerca.
    send(state, data, 1, { type: 'dig', tiles: [pt(11, 6)] });
    const near = state.tasks.find((t) => t.tile === 6 * state.width + 11)!;
    imp.x = 10.5;
    imp.y = 6.5;
    applyCommand(state, data, 1, { type: 'slap', id: imp.id, kind: 'imp' });
    run(state, data, 1);
    expect(imp.taskId).toBe(near.id);
    expect(getTask(state, digId)?.reservedBy).toBe(0);
  });
});
