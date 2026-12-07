import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DOCKS,
  DOCKS_STORAGE_KEY,
  dockOfKey,
  loadDocks,
  saveDocks,
  toggleDock,
} from './docks';

/** Almacenamiento de mentira, como localStorage. */
function memory(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

describe('paneles plegables de los bordes', () => {
  it('al empezar se ven el minimapa y la lista; los atajos, plegados', () => {
    expect(loadDocks(memory())).toEqual({ minimap: false, list: false, help: true });
    expect(loadDocks(null)).toEqual(DEFAULT_DOCKS);
  });

  it('plegar y desplegar se recuerda para la próxima partida', () => {
    const m = memory();
    const s = toggleDock(toggleDock(DEFAULT_DOCKS, 'minimap'), 'help');
    expect(s).toEqual({ minimap: true, list: false, help: false });
    saveDocks(m, s);
    expect(loadDocks(m)).toEqual(s);
    expect(toggleDock(s, 'minimap').minimap).toBe(false);
  });

  it('lo guardado que no se entiende vuelve a lo de siempre, campo a campo', () => {
    expect(loadDocks(memory({ [DOCKS_STORAGE_KEY]: '{roto' }))).toEqual(DEFAULT_DOCKS);
    expect(
      loadDocks(memory({ [DOCKS_STORAGE_KEY]: JSON.stringify({ list: true, minimap: 'sí' }) })),
    ).toEqual({ ...DEFAULT_DOCKS, list: true });
  });

  it('sin almacenamiento que funcione, no falla', () => {
    const broken = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
    };
    expect(loadDocks(broken)).toEqual(DEFAULT_DOCKS);
    expect(() => saveDocks(broken, DEFAULT_DOCKS)).not.toThrow();
  });

  it('cada panel tiene su tecla', () => {
    expect(dockOfKey('n')).toBe('minimap');
    expect(dockOfKey('L')).toBe('list');
    expect(dockOfKey('h')).toBe('help');
    expect(dockOfKey('q')).toBeNull();
  });
});
