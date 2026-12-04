import { describe, expect, it } from 'vitest';
import { AUTOSAVE_EVERY_MS, startAutosave, type AutosaveWindow } from './autosave';

function fakeWindow() {
  const listeners = new Map<string, () => void>();
  const timers: Array<{ fn: () => void; ms: number }> = [];
  const win: AutosaveWindow & { fire(type: string): void } = {
    addEventListener: (type, fn) => listeners.set(type, fn),
    setInterval: (fn, ms) => timers.push({ fn, ms }),
    document: {
      visibilityState: 'visible',
      addEventListener: (type, fn) => listeners.set(type, fn),
    },
    fire: (type) => listeners.get(type)?.(),
  };
  return { win, timers };
}

describe('guardado automático', () => {
  it('guarda al empezar, cada cierto tiempo, al ocultarse la página y al salir', () => {
    const { win, timers } = fakeWindow();
    let saves = 0;
    startAutosave(win, () => saves++);
    expect(saves).toBe(1);
    expect(timers[0]?.ms).toBe(AUTOSAVE_EVERY_MS);
    timers[0]?.fn();
    expect(saves).toBe(2);
    win.fire('visibilitychange'); // sigue visible: no guarda
    expect(saves).toBe(2);
    win.document.visibilityState = 'hidden';
    win.fire('visibilitychange');
    expect(saves).toBe(3);
    win.fire('pagehide');
    expect(saves).toBe(4);
  });

  it('un guardado que falla no rompe nada', () => {
    const { win, timers } = fakeWindow();
    expect(() =>
      startAutosave(win, () => {
        throw new Error('sin espacio');
      }),
    ).not.toThrow();
    expect(() => timers[0]?.fn()).not.toThrow();
  });
});
