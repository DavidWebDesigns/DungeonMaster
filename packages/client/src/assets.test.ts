/**
 * Guarda de los modelos 3D: el manifiesto es válido, cada modelo que declara existe en disco y se usa en los datos.
 * Los primeros son las salas (`room_*`) y el Imp (`creature_imp`), hechos en Blender; lo demás sigue con piezas
 * hechas en código.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AssetManifest } from '@dm/shared';
import { loadGameData } from './data/loadGameData';
import { ROOM_MODEL_URLS } from './render/roomModels';
import {
  CREATURE_GLB_OF_TYPE,
  CREATURE_MODEL_HEIGHT,
  CREATURE_MODEL_URLS,
} from './render/creatureModels';
import { rigOf } from './render/models';
import { lookOf } from './render/creatureStyle';

/** El JSON de un .glb (primer trozo del archivo): nombres de nodos y de los huesos de su piel. */
function glbJson(file: string): {
  nodes?: { name?: string }[];
  skins?: { joints: number[] }[];
  materials?: { name?: string; emissiveTexture?: { index: number } }[];
} {
  const buf = readFileSync(file);
  const length = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + length).toString('utf8')) as ReturnType<typeof glbJson>;
}

const root = resolve(__dirname, '../../../assets');
const manifest = AssetManifest.parse(
  JSON.parse(readFileSync(resolve(root, 'assetManifest.json'), 'utf8')),
);
const data = loadGameData();

describe('assetManifest.json', () => {
  it('cada modelo declarado existe en disco', () => {
    const missing = Object.entries(manifest.models)
      .filter(([, m]) => !existsSync(resolve(root, m.file)))
      .map(([id, m]) => `${id} → ${m.file}`);
    expect(missing).toEqual([]);
  });

  it('no declara modelos que los datos no usan (un id mal escrito sería un modelo que nunca se ve)', () => {
    const used = new Set<string>([
      ...data.creatures.map((c) => c.modelId),
      ...data.rooms.map((r) => r.modelId),
      ...data.traps.map((t) => t.modelId),
    ]);
    const orphans = Object.keys(manifest.models).filter((id) => !used.has(id));
    expect(orphans).toEqual([]);
  });

  it('cada modelo de sala que carga el cliente está en el manifiesto y es de una sala', () => {
    for (const id of Object.keys(ROOM_MODEL_URLS)) {
      expect(manifest.models[id], id).toBeDefined();
      expect(
        data.rooms.some((r) => r.modelId === id),
        id,
      ).toBe(true);
    }
  });

  it('cada modelo de criatura que carga el cliente está en el manifiesto y es de una criatura', () => {
    for (const id of Object.keys(CREATURE_MODEL_URLS)) {
      expect(manifest.models[id], id).toBeDefined();
      expect(
        data.creatures.some((c) => c.modelId === id),
        id,
      ).toBe(true);
    }
  });

  it('cada criatura con modelo .glb usa el modelId de creatures.json, que carga y tiene su alto', () => {
    for (const [type, id] of Object.entries(CREATURE_GLB_OF_TYPE)) {
      expect(data.creatures.find((c) => c.id === type)?.modelId, type).toBe(id);
      expect(CREATURE_MODEL_URLS[id], id).toBeDefined();
      expect(CREATURE_MODEL_HEIGHT[id], id).toBeGreaterThan(1);
    }
  });

  it('una criatura con huesos de más (alas, aureola, arma) los trae también en su .glb, con su punto de giro', () => {
    for (const [type, id] of Object.entries(CREATURE_GLB_OF_TYPE)) {
      const extra = rigOf(lookOf(type), type).extra;
      if (!extra) continue;
      const json = glbJson(resolve(root, manifest.models[id]!.file));
      const names = (json.nodes ?? []).map((n) => n.name ?? '');
      const joints = (json.skins?.[0]?.joints ?? []).map((j) => names[j]);
      for (const bone of Object.keys(extra.pivots)) {
        expect(joints, `${id}: hueso ${bone}`).toContain(bone);
        expect(names, `${id}: pivot_${bone}`).toContain(`pivot_${bone}`);
      }
    }
  });

  it('la lava de la Salamandra y el visor del Caballero negro brillan solos: su .glb trae textura emisiva', () => {
    for (const id of ['creature_salamander', 'creature_dark_knight']) {
      const json = glbJson(resolve(root, manifest.models[id]!.file));
      const main = (json.materials ?? []).find((m) => !(m.name ?? '').endsWith('_Owner'));
      expect(main?.emissiveTexture, id).toBeDefined();
    }
  });

  it('rechaza una ruta que no sea un .glb de models/', () => {
    expect(
      AssetManifest.safeParse({ version: 1, models: { a: { file: 'otro/a.png' } } }).success,
    ).toBe(false);
  });
});
