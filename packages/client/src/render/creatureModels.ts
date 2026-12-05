/**
 * Modelos .glb de criaturas hechos en Blender (`assets/models/creatures`, declarados en `assets/assetManifest.json`).
 * Se cargan una vez, en segundo plano; mientras no estén (o si no cargan), la criatura usa su modelo de piezas.
 *
 * Del .glb se saca una sola malla con piel (huesos del juego: root, head, armL, armR, legL, legR), su textura y los
 * puntos de giro (vacíos `pivot_<hueso>`). Las caras con un material `*_Owner` llevan el color del jugador. El modelo
 * se escala a la altura del personaje y se centra como su cápsula (pies en -altura/2, cara hacia +z); se refleja si
 * hace falta para que `armR` quede en +x, como en los modelos de piezas (la mano del pico), y los triángulos quedan en
 * el sentido de las mallas del juego.
 */
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Material } from '@babylonjs/core/Materials/material';
import { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import darkKnightUrl from '../../../../assets/models/creatures/creature_dark_knight.glb?url';
import goblinUrl from '../../../../assets/models/creatures/creature_goblin.glb?url';
import salamanderUrl from '../../../../assets/models/creatures/creature_salamander.glb?url';
import trollUrl from '../../../../assets/models/creatures/creature_troll.glb?url';
import vampireUrl from '../../../../assets/models/creatures/creature_vampire.glb?url';
import warlockUrl from '../../../../assets/models/creatures/creature_warlock.glb?url';
import bileDemonUrl from '../../../../assets/models/creatures/creature_bile_demon.glb?url';
import torturerUrl from '../../../../assets/models/creatures/creature_torturer.glb?url';
import skeletonUrl from '../../../../assets/models/creatures/creature_skeleton.glb?url';
import witchUrl from '../../../../assets/models/creatures/creature_witch.glb?url';
import impUrl from '../../../../assets/models/creatures/creature_imp.glb?url';
import { BONES, type BoneName, type Rig } from './models';
import type { RGB } from './palette';
import { ensureGltfLoaders } from './roomModels';

type V3 = [number, number, number];

/** Dónde está el .glb de cada `modelId` de criatura. */
export const CREATURE_MODEL_URLS: Readonly<Record<string, string>> = {
  creature_imp: impUrl,
  creature_goblin: goblinUrl,
  creature_troll: trollUrl,
  creature_dark_knight: darkKnightUrl,
  creature_salamander: salamanderUrl,
  creature_vampire: vampireUrl,
  creature_warlock: warlockUrl,
  creature_bile_demon: bileDemonUrl,
  creature_torturer: torturerUrl,
  creature_skeleton: skeletonUrl,
  creature_witch: witchUrl,
};

/**
 * Modelo .glb de cada tipo de criatura que ya tiene uno (el mismo `modelId` que en creatures.json; una prueba lo
 * comprueba). Las demás siguen con sus piezas hechas en código.
 */
export const CREATURE_GLB_OF_TYPE: Readonly<Record<string, string>> = {
  goblin: 'creature_goblin',
  troll: 'creature_troll',
  darkKnight: 'creature_dark_knight',
  salamander: 'creature_salamander',
  vampire: 'creature_vampire',
  warlock: 'creature_warlock',
  bileDemon: 'creature_bile_demon',
  torturer: 'creature_torturer',
  skeleton: 'creature_skeleton',
  witch: 'creature_witch',
};

/**
 * Alto del dibujo del modelo respecto a la cápsula del personaje: orejas, capucha o cuernos sobresalen por encima de
 * la cápsula, así que el modelo entero es algo más alto que ella.
 */
export const CREATURE_MODEL_HEIGHT: Readonly<Record<string, number>> = {
  creature_imp: 1.15,
  creature_goblin: 1.15,
  creature_troll: 1.05,
  creature_dark_knight: 1.1,
  creature_salamander: 1.15,
  creature_vampire: 1.05,
  creature_warlock: 1.15,
  creature_bile_demon: 1.05,
  creature_torturer: 1.12,
  creature_skeleton: 1.12,
  creature_witch: 1.15,
};

/** Lo que se lee de un .glb, tal cual (espacio del archivo). */
export interface RawCreatureModel {
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
  uvs: ArrayLike<number>;
  indices: ArrayLike<number>;
  /** Cuatro huesos y cuatro pesos por vértice (índices en `boneNames`). */
  boneIndices: ArrayLike<number>;
  boneWeights: ArrayLike<number>;
  boneNames: readonly string[];
  /** 1 en los vértices del color del jugador. */
  owner: Uint8Array;
  pivots: Readonly<Record<string, V3>>;
}

/** Malla lista para el juego: espacio del modelo, huesos en el orden de `BONES`. */
export interface CreatureGeometry {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  boneIndices: Float32Array;
  boneWeights: Float32Array;
  owner: Uint8Array;
  rig: Rig;
}

/**
 * Pasa un modelo leído al espacio del juego: altura total `height`, pies en `-footY` (la mitad de la cápsula), cara
 * hacia +z y `armR` en +x (si no, lo refleja e invierte el orden de los triángulos para que no se vea del revés).
 */
export function toGameSpace(
  raw: RawCreatureModel,
  height: number,
  footY: number,
): CreatureGeometry {
  const n = Math.floor(raw.positions.length / 3);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = raw.positions[i * 3 + 1] as number;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const s = height / Math.max(1e-6, maxY - minY);
  const armR = raw.pivots.armR;
  const flip = armR !== undefined && armR[0] < 0 ? -1 : 1;
  const at = (x: number, y: number, z: number): V3 => [flip * x * s, (y - minY) * s - footY, z * s];

  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = at(
      raw.positions[i * 3] as number,
      raw.positions[i * 3 + 1] as number,
      raw.positions[i * 3 + 2] as number,
    );
    positions.set(p, i * 3);
    normals.set(
      [
        flip * ((raw.normals[i * 3] as number | undefined) ?? 0),
        (raw.normals[i * 3 + 1] as number | undefined) ?? 1,
        (raw.normals[i * 3 + 2] as number | undefined) ?? 0,
      ],
      i * 3,
    );
  }
  // glTF da los triángulos en sentido antihorario y las mallas del juego (constructores de Babylon) en horario: se
  // invierten, salvo si el reflejo ya los invirtió.
  const indices = Uint32Array.from(raw.indices);
  if (flip > 0) {
    for (let t = 0; t + 2 < indices.length; t += 3) {
      const b = indices[t + 1] as number;
      indices[t + 1] = indices[t + 2] as number;
      indices[t + 2] = b;
    }
  }
  // Huesos del archivo → huesos del juego (uno desconocido cuenta como el cuerpo).
  const toGame = raw.boneNames.map((name) => {
    const k = BONES.indexOf(name as BoneName);
    return k < 0 ? 0 : k;
  });
  const boneIndices = new Float32Array(n * 4);
  const boneWeights = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) {
    boneIndices[i] = toGame[raw.boneIndices[i] as number] ?? 0;
    boneWeights[i] = raw.boneWeights[i] as number;
  }
  const pivots = {} as Record<BoneName, V3>;
  for (const b of BONES) {
    const p = raw.pivots[b];
    pivots[b] = p ? at(p[0], p[1], p[2]) : [0, 0, 0];
  }
  return {
    positions,
    normals,
    uvs: Float32Array.from(raw.uvs),
    indices,
    boneIndices,
    boneWeights,
    owner: raw.owner,
    rig: { pivots, neckY: pivots.head[1], neckBlend: 0.02 * s },
  };
}

/** Lee la malla con piel, sus huesos, las caras del dueño y los puntos de giro de un .glb cargado. */
function readContainer(
  c: AssetContainer,
): { raw: RawCreatureModel; texture: BaseTexture | null } | null {
  const mesh = c.meshes.find(
    (m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0 && !!m.skeleton,
  );
  if (!mesh?.skeleton) return null;
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const indices = mesh.getIndices();
  const boneIndices = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
  const boneWeights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
  if (!positions || !indices || !boneIndices || !boneWeights) return null;
  const n = positions.length / 3;
  const owner = new Uint8Array(n);
  const materialOf = (k: number): Material | null =>
    mesh.material instanceof MultiMaterial
      ? (mesh.material.subMaterials[k] ?? null)
      : mesh.material;
  for (const sm of mesh.subMeshes) {
    if (!(materialOf(sm.materialIndex)?.name.endsWith('_Owner') ?? false)) continue;
    for (let k = sm.indexStart; k < sm.indexStart + sm.indexCount; k++)
      owner[indices[k] as number] = 1;
  }
  const pivots: Record<string, V3> = {};
  for (const t of c.transformNodes) {
    if (!t.name.startsWith('pivot_')) continue;
    const p = t.position;
    pivots[t.name.slice('pivot_'.length)] = [p.x, p.y, p.z];
  }
  const firstMat = materialOf(0) as PBRMaterial | null;
  return {
    raw: {
      positions,
      normals: mesh.getVerticesData(VertexBuffer.NormalKind) ?? [],
      uvs: mesh.getVerticesData(VertexBuffer.UVKind) ?? new Float32Array(n * 2),
      indices,
      boneIndices,
      boneWeights,
      boneNames: mesh.skeleton.bones.map((b) => b.name),
      owner,
      pivots,
    },
    texture: firstMat?.albedoTexture ?? c.textures[0] ?? null,
  };
}

interface LoadedModel {
  raw: RawCreatureModel;
  texture: BaseTexture | null;
  container: AssetContainer;
}

export class CreatureModels {
  private readonly loaded = new Map<string, LoadedModel>();

  /** `onLoaded` avisa cuando llega un modelo, para rehacer las criaturas que lo usan. */
  constructor(
    private readonly scene: Scene,
    onLoaded: () => void,
  ) {
    ensureGltfLoaders();
    for (const [id, url] of Object.entries(CREATURE_MODEL_URLS)) {
      LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' })
        .then((c) => {
          const read = readContainer(c);
          if (!read) {
            c.dispose();
            return;
          }
          this.loaded.set(id, { ...read, container: c });
          onLoaded();
        })
        .catch(() => {
          // Sin el modelo, la criatura sigue con sus piezas hechas en código.
        });
    }
  }

  /**
   * El cuerpo del modelo `modelId` (con colores por vértice y piel, listo para `buildModelMesh`) y su esqueleto, o
   * null si aún no ha cargado. `height` es la altura total del dibujo; `footY`, la mitad de la cápsula.
   */
  core(
    modelId: string,
    name: string,
    height: number,
    footY: number,
    ownerColor: RGB,
  ): { mesh: Mesh; rig: Rig; texture: BaseTexture | null } | null {
    const m = this.loaded.get(modelId);
    if (!m) return null;
    const g = toGameSpace(m.raw, height, footY);
    const mesh = new Mesh(name, this.scene);
    const vd = new VertexData();
    vd.positions = g.positions;
    vd.normals = g.normals;
    vd.uvs = g.uvs;
    vd.indices = g.indices;
    vd.matricesIndices = g.boneIndices;
    vd.matricesWeights = g.boneWeights;
    const n = g.positions.length / 3;
    const colors = new Float32Array(n * 4);
    for (let i = 0; i < n; i++)
      colors.set(
        g.owner[i] ? [ownerColor[0], ownerColor[1], ownerColor[2], 1] : [1, 1, 1, 1],
        i * 4,
      );
    vd.colors = colors;
    vd.applyToMesh(mesh);
    return { mesh, rig: g.rig, texture: m.texture };
  }

  dispose(): void {
    for (const m of this.loaded.values()) m.container.dispose();
    this.loaded.clear();
  }
}
