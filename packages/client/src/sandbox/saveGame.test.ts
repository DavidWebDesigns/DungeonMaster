import { describe, expect, it } from 'vitest';
import { dataForMap, loadGameData } from '../data/loadGameData';
import { Sandbox } from './sandbox';
import {
  SAVE_KEY,
  dataFingerprint,
  makeSave,
  readSave,
  sandboxFromSave,
  writeSave,
  type SaveStorage,
} from './saveGame';

const data = loadGameData();

function memoryStorage(): SaveStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => void items.set(k, v),
    removeItem: (k) => void items.delete(k),
  };
}

function play(sb: Sandbox, seconds: number) {
  for (let i = 0; i < seconds; i++) sb.advance(1000);
}

const dataFor = (id: string) => dataForMap(data, id);

describe('partida guardada', () => {
  it('guardar, cargar y seguir da exactamente la misma partida que no haberse parado (con bots)', () => {
    const original = new Sandbox(data, 7, { rivals: 3, difficulty: 'normal' });
    play(original, 90);
    const storage = memoryStorage();
    expect(writeSave(storage, makeSave(original, 1000))).toBeNull();
    const loaded = readSave(storage, dataFor);
    if (!loaded.ok) throw new Error(String(loaded.error));
    const resumed = sandboxFromSave(dataFor(loaded.save.mapId), loaded.save);
    expect(resumed.hash()).toBe(original.hash());
    play(original, 120);
    play(resumed, 120);
    expect(resumed.state.tick).toBe(original.state.tick);
    expect(resumed.hash()).toBe(original.hash());
    expect([...resumed.stats]).toEqual([...original.stats]);
  }, 30000); // Partida de 4 con bots: con la máquina cargada pasa de los 5 s por defecto.

  it('se guarda el mapa de la partida y se retoma en ese mapa', () => {
    const small = dataFor('map-4p-small');
    const sb = new Sandbox(small, 3, { rivals: 1 });
    play(sb, 5);
    const storage = memoryStorage();
    writeSave(storage, makeSave(sb, 0));
    const loaded = readSave(storage, dataFor);
    if (!loaded.ok) throw new Error(String(loaded.error));
    expect(loaded.save.mapId).toBe('map-4p-small');
    const resumed = sandboxFromSave(dataFor(loaded.save.mapId), loaded.save);
    expect(resumed.state.width).toBe(48);
    expect(resumed.versus).toBe(true);
  });

  it('seguir jugando después de guardar no cambia lo guardado', () => {
    const sb = new Sandbox(data, 1, { rivals: 1 });
    const save = makeSave(sb, 0);
    const tick = save.snapshot.state.tick;
    play(sb, 10);
    expect(save.snapshot.state.tick).toBe(tick);
  });

  it('sin partida guardada no hay error; dañada o de otra versión, sí', () => {
    const storage = memoryStorage();
    expect(readSave(storage, dataFor)).toEqual({ ok: false, error: null });
    storage.setItem(SAVE_KEY, '{no es json');
    expect(readSave(storage, dataFor)).toMatchObject({ ok: false, error: /dañada/ });
    storage.setItem(SAVE_KEY, JSON.stringify({ format: 999 }));
    expect(readSave(storage, dataFor)).toMatchObject({ ok: false, error: /versión/ });
  });

  it('si cambiaron los datos del juego, la partida no se retoma', () => {
    const storage = memoryStorage();
    writeSave(storage, makeSave(new Sandbox(data, 1), 0));
    const changed = structuredClone(data);
    changed.global.startingGold += 1;
    expect(dataFingerprint(changed)).not.toBe(dataFingerprint(data));
    expect(readSave(storage, () => changed)).toMatchObject({ ok: false, error: /reglas/ });
  });

  it('si el navegador no deja guardar, avisa en vez de romperse', () => {
    const full: SaveStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    expect(writeSave(full, makeSave(new Sandbox(data, 1), 0))).toMatch(/no dejó guardar/);
  });
});
