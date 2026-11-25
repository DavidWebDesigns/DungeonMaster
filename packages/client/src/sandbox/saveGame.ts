/**
 * Partida guardada en el navegador (una sola ranura en localStorage). Solo para partidas locales (sola o contra
 * bots): en red el estado es del servidor y salir cuenta como rendirse.
 *
 * Se guarda la foto completa de la simulación, no el registro de comandos: así se retoma al instante y las trampas
 * de pruebas (F9) no rompen el guardado. Si los datos del juego cambiaron desde que se guardó, la partida no se
 * puede retomar (las reglas ya no serían las mismas) y se avisa.
 */
import type { DataSet } from '@dm/shared';
import { Sandbox, type SandboxSnapshot } from './sandbox';

export const SAVE_KEY = 'dm.save';
/** Sube si cambia la forma de lo guardado. */
export const SAVE_FORMAT = 1;

export interface SavedGame {
  format: number;
  /** Huella de los datos del juego con que se jugó. */
  dataHash: string;
  /** Mapa de la partida (id de global.maps). */
  mapId: string;
  /** Momento del guardado (lo pone quien llama: el cliente usa el reloj del navegador). */
  savedAt: number;
  /** Minutos de partida jugados, para mostrarlo en el menú. */
  minutes: number;
  snapshot: SandboxSnapshot;
}

/** Lo mínimo de localStorage que se usa (las pruebas pasan uno en memoria). */
export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Huella FNV-1a de los datos del juego: cambia si cambia cualquier número de /data. */
export function dataFingerprint(data: DataSet): string {
  const text = JSON.stringify(data);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function makeSave(sandbox: Sandbox, savedAt: number): SavedGame {
  const snapshot = sandbox.snapshotForSave();
  return {
    format: SAVE_FORMAT,
    dataHash: dataFingerprint(sandbox.data),
    mapId: sandbox.data.map.id,
    savedAt,
    minutes: Math.floor(snapshot.state.tick / sandbox.data.global.tickRate / 60),
    snapshot,
  };
}

/** Guarda la partida (reemplaza la anterior). Devuelve un error legible si el navegador no deja guardar. */
export function writeSave(storage: SaveStorage, save: SavedGame): string | null {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return null;
  } catch {
    return 'El navegador no dejó guardar la partida (¿sin espacio o en modo privado?).';
  }
}

export type LoadResult = { ok: true; save: SavedGame } | { ok: false; error: string | null };

/**
 * Lee la partida guardada. `dataFor` da los datos del juego con el mapa guardado. error null = no hay partida guardada.
 */
export function readSave(storage: SaveStorage, dataFor: (mapId: string) => DataSet): LoadResult {
  const text = storage.getItem(SAVE_KEY);
  if (text === null) return { ok: false, error: null };
  let save: SavedGame;
  try {
    save = JSON.parse(text) as SavedGame;
  } catch {
    return { ok: false, error: 'La partida guardada está dañada.' };
  }
  if (!save || save.format !== SAVE_FORMAT || !save.snapshot)
    return { ok: false, error: 'La partida guardada es de una versión anterior del juego.' };
  let data: DataSet;
  try {
    data = dataFor(save.mapId);
  } catch {
    return { ok: false, error: 'El mapa de la partida guardada ya no existe.' };
  }
  if (dataFingerprint(data) !== save.dataHash)
    return {
      ok: false,
      error:
        'Las reglas del juego cambiaron desde que guardaste: esa partida ya no se puede retomar.',
    };
  return { ok: true, save };
}

/** Crea el sandbox de una partida guardada (ya comprobada con `readSave`). */
export function sandboxFromSave(data: DataSet, save: SavedGame): Sandbox {
  const s = save.snapshot;
  return new Sandbox(data, s.seed, s.options, s);
}
