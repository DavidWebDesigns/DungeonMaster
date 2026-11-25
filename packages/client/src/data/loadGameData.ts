/**
 * Carga los JSON de /data/mvp dentro del navegador (Vite los empaqueta) y los valida con zod,
 * igual que hace el servidor al arrancar. Si algo está roto, falla con un mensaje legible.
 */
import {
  dataSetWithMap,
  formatDataErrors,
  parseDataSet,
  type DataSet,
  type RawDataFiles,
} from '@dm/shared';
import global from '../../../../data/mvp/global.json';
import terrain from '../../../../data/mvp/terrain.json';
import rooms from '../../../../data/mvp/rooms.json';
import creatures from '../../../../data/mvp/creatures.json';
import spells from '../../../../data/mvp/spells.json';
import traps from '../../../../data/mvp/traps.json';
import abilities from '../../../../data/mvp/abilities.json';
import pve from '../../../../data/mvp/pve.json';
import progression from '../../../../data/mvp/progression.json';
import mood from '../../../../data/mvp/mood.json';
import economy from '../../../../data/mvp/economy.json';
import map from '../../../../data/mvp/maps/map-4p-01.json';
import mapSmall from '../../../../data/mvp/maps/map-4p-small.json';
import mapLarge from '../../../../data/mvp/maps/map-4p-large.json';

/** Todos los mapas de global.maps, por id (Vite los empaqueta junto al resto de datos). */
const RAW_MAPS: Record<string, unknown> = {
  [map.id]: map,
  [mapSmall.id]: mapSmall,
  [mapLarge.id]: mapLarge,
};

export function rawGameData(): RawDataFiles {
  return {
    global,
    terrain,
    rooms,
    creatures,
    spells,
    traps,
    abilities,
    pve,
    progression,
    mood,
    economy,
    map,
  };
}

export function loadGameData(raw: RawDataFiles = rawGameData()): DataSet {
  const result = parseDataSet(structuredClone(raw));
  if (!result.ok) throw new Error(`Datos del juego inválidos:\n${formatDataErrors(result.errors)}`);
  return result.data;
}

/** Los datos con otro mapa de global.maps (otro tamaño). Falla con un mensaje legible si el mapa no existe o está roto. */
export function dataForMap(base: DataSet, mapId: string): DataSet {
  if (mapId === base.map.id) return base;
  const raw = RAW_MAPS[mapId];
  if (raw === undefined) throw new Error(`Mapa desconocido: ${mapId}`);
  const result = dataSetWithMap(base, structuredClone(raw));
  if (!result.ok)
    throw new Error(`Mapa inválido:
${formatDataErrors(result.errors)}`);
  return result.data;
}
