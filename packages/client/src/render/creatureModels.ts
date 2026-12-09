/**
 * Modelos .glb de criaturas hechos en Blender (`assets/models/creatures`, declarados en `assets/assetManifest.json`).
 * Se cargan una vez, en segundo plano; mientras no estén (o si no cargan), la criatura usa su modelo de piezas.
 *
 * Del .glb se saca una sola malla con piel (huesos del juego: root, head, armL, armR, legL, legR y, si los trae, los de
 * más: wingL, wingR, halo, prop), su textura y los puntos de giro (vacíos `pivot_<hueso>`). Las caras con un material `*_Owner` llevan el color del jugador. El modelo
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
import fallenAngelUrl from '../../../../assets/models/creatures/creature_fallen_angel.glb?url';
import ghostUrl from '../../../../assets/models/creatures/creature_ghost.glb?url';
import executionerUrl from '../../../../assets/models/creatures/creature_executioner.glb?url';
import { BONES, type BoneName, type ExtraRig, type Rig } from './models';
import { EXTRA_BONES, type ExtraBone } from '../feel/extraPose';
import { skinTint, type RGB } from './palette';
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
  creature_fallen_angel: fallenAngelUrl,
  creature_ghost: ghostUrl,
  creature_executioner: executionerUrl,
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
  fallenAngel: 'creature_fallen_angel',
  ghost: 'creature_ghost',
  executioner: 'creature_executioner',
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
  creature_fallen_angel: 1.12,
  creature_ghost: 1.12,
  creature_executioner: 1.22,
};

/**
 * De qué hueso del juego cuelga cada hueso de más de un .glb (alas en la espalda, aureola sobre la cabeza, arma en la
 * mano), como en los modelos de piezas (`EXTRA_RIGS` en models.ts).
 */
export const GLB_EXTRA_PARENT: Readonly<Record<ExtraBone, BoneName>> = {
  wingL: 'root',
  wingR: 'root',
  halo: 'head',
  prop: 'armR',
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
  /** 1 en los vértices del color del jugador (`_Owner`) y 2 en la piel teñida de ese color (`_Skin`). */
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
  // Huesos de más (alas, aureola, arma) que el archivo trae con su punto de giro: se mueven como en los modelos de
  // piezas (feel/extraPose.ts), con el mismo orden de índices que `buildModelMesh` (tras los seis de siempre).
  const extraPivots: ExtraRig['pivots'] = {};
  const extraParent: ExtraRig['parent'] = {};
  for (const b of EXTRA_BONES) {
    const p = raw.pivots[b];
    if (!p || !raw.boneNames.includes(b)) continue;
    extraPivots[b] = at(p[0], p[1], p[2]);
    extraParent[b] = GLB_EXTRA_PARENT[b];
  }
  // Huesos del archivo → huesos del juego (uno desconocido cuenta como el cuerpo).
  const toGame = raw.boneNames.map((name) => {
    const k = BONES.indexOf(name as BoneName);
    if (k >= 0) return k;
    const e = EXTRA_BONES.indexOf(name as ExtraBone);
    return e >= 0 && extraPivots[name as ExtraBone] ? BONES.length + e : 0;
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
    rig: {
      pivots,
      neckY: pivots.head[1],
      neckBlend: 0.02 * s,
      ...(Object.keys(extraPivots).length > 0
        ? { extra: { pivots: extraPivots, parent: extraParent } }
        : {}),
    },
  };
}

/** Una pieza de malla de un .glb (el cargador hace una malla por material). */
export interface ModelPrimitive {
  positions: ArrayLike<number>;
  normals: ArrayLike<number> | null;
  uvs: ArrayLike<number> | null;
  indices: ArrayLike<number>;
  boneIndices: ArrayLike<number>;
  boneWeights: ArrayLike<number>;
  material: string;
  /** Marca de cada vértice, si la pieza mezcla materiales en submallas (si no, sale de `material`). */
  owner?: Uint8Array;
}

/** Qué es cada material: 1 las piezas del dueño (`_Owner`), 2 la piel teñida (`_Skin`), 0 lo demás. */
export function ownerKindOf(material: string): number {
  return material.endsWith('_Owner') ? 1 : material.endsWith('_Skin') ? 2 : 0;
}

/**
 * Junta en una sola malla las piezas de un modelo (una por material, con el mismo esqueleto): sin esto solo se leía la
 * primera y las piezas del color del jugador o la piel teñida no llegaban a dibujarse.
 */
export function mergePrimitives(
  parts: readonly ModelPrimitive[],
): Omit<RawCreatureModel, 'boneNames' | 'pivots'> {
  const total = parts.reduce((n, p) => n + p.positions.length / 3, 0);
  const indexCount = parts.reduce((n, p) => n + p.indices.length, 0);
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const boneIndices = new Float32Array(total * 4);
  const boneWeights = new Float32Array(total * 4);
  const indices = new Uint32Array(indexCount);
  const owner = new Uint8Array(total);
  let v = 0;
  let k = 0;
  for (const p of parts) {
    const n = p.positions.length / 3;
    positions.set(p.positions, v * 3);
    if (p.normals) normals.set(p.normals, v * 3);
    if (p.uvs) uvs.set(p.uvs, v * 2);
    boneIndices.set(p.boneIndices, v * 4);
    boneWeights.set(p.boneWeights, v * 4);
    if (p.owner) owner.set(p.owner, v);
    else owner.fill(ownerKindOf(p.material), v, v + n);
    for (let i = 0; i < p.indices.length; i++) indices[k + i] = (p.indices[i] as number) + v;
    v += n;
    k += p.indices.length;
  }
  return { positions, normals, uvs, indices, boneIndices, boneWeights, owner };
}

/** Lee la malla con piel (todas sus piezas), sus huesos, las caras del dueño y los puntos de giro de un .glb cargado. */
function readContainer(
  c: AssetContainer,
): { raw: RawCreatureModel; texture: BaseTexture | null; glow: BaseTexture | null } | null {
  const skinned = c.meshes.filter(
    (m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0 && !!m.skeleton,
  );
  const first = skinned[0];
  if (!first?.skeleton) return null;
  const parts: ModelPrimitive[] = [];
  let texture: BaseTexture | null = null;
  // Textura emisiva (lava, llamas): lo que brilla solo, aunque la sala esté a oscuras.
  let glow: BaseTexture | null = null;
  for (const mesh of skinned) {
    if (mesh.skeleton !== first.skeleton) continue;
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getIndices();
    const boneIndices = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
    const boneWeights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
    if (!positions || !indices || !boneIndices || !boneWeights) continue;
    // Con varios materiales en una misma malla, cada submalla es una pieza.
    const materialOf = (k: number): Material | null =>
      mesh.material instanceof MultiMaterial
        ? (mesh.material.subMaterials[k] ?? null)
        : mesh.material;
    const kinds = new Map<number, string>();
    for (const sm of mesh.subMeshes)
      kinds.set(sm.materialIndex, materialOf(sm.materialIndex)?.name ?? '');
    const multi = mesh.subMeshes.length > 1 && new Set(kinds.values()).size > 1;
    texture ??= ((materialOf(0) as PBRMaterial | null)?.albedoTexture ??
      null) as BaseTexture | null;
    glow ??= ((materialOf(0) as PBRMaterial | null)?.emissiveTexture ?? null) as BaseTexture | null;
    const common = {
      positions,
      normals: mesh.getVerticesData(VertexBuffer.NormalKind),
      uvs: mesh.getVerticesData(VertexBuffer.UVKind),
      boneIndices,
      boneWeights,
    };
    if (!multi) {
      parts.push({ ...common, indices, material: materialOf(0)?.name ?? '' });
      continue;
    }
    // Varios materiales en submallas: la marca de cada vértice sale de sus triángulos.
    const marks = new Uint8Array(positions.length / 3);
    for (const sm of mesh.subMeshes) {
      const kind = ownerKindOf(materialOf(sm.materialIndex)?.name ?? '');
      for (let k = sm.indexStart; k < sm.indexStart + sm.indexCount; k++)
        if (kind) marks[indices[k] as number] = kind;
    }
    parts.push({ ...common, indices, material: '', owner: marks });
  }
  if (parts.length === 0) return null;
  const merged = mergePrimitives(parts);
  const pivots: Record<string, V3> = {};
  for (const t of c.transformNodes) {
    if (!t.name.startsWith('pivot_')) continue;
    const p = t.position;
    pivots[t.name.slice('pivot_'.length)] = [p.x, p.y, p.z];
  }
  return {
    raw: { ...merged, boneNames: first.skeleton.bones.map((b) => b.name), pivots },
    texture: texture ?? c.textures[0] ?? null,
    glow,
  };
}

/**
 * Paleta de los modelos de Blender (creature_kit.py): 16 filas de color de 16 × 16 píxeles y, en cada fila, 16 tonos de
 * izquierda a derecha (0,72 … 1,32). Cada cara toma un tono, y por eso se ven facetas.
 */
export const PALETTE_CELLS = 16;
const MID_SHADE = 7;
const paletteShade = (col: number) => 0.72 + 0.04 * col;

/** Ángulo por debajo del cual dos caras que comparten esquina se dibujan como una superficie suave. */
export const SMOOTH_ANGLE_DEG = 70;

/**
 * Formas suaves sin más triángulos: las caras dejan de verse como facetas.
 * - Normales: en cada esquina, la media de las normales de las copias del vértice (el .glb parte cada vértice por
 *   cara) que no forman un ángulo mayor que `angleDeg` con la suya; las aristas vivas (armaduras, filos) se conservan.
 * - Color: el tono de cada cara pasa al color del vértice, como media de las caras del mismo color que comparten la
 *   esquina, y la textura se lee en el tono medio; el color pasa de una cara a otra en degradado.
 * Devuelve normales y coordenadas nuevas y el tono de cada vértice (multiplica el color).
 */
export function smoothSurface(
  positions: ArrayLike<number>,
  normals: ArrayLike<number>,
  uvs: ArrayLike<number>,
  angleDeg = SMOOTH_ANGLE_DEG,
): { normals: Float32Array; uvs: Float32Array; shade: Float32Array } {
  const n = Math.floor(positions.length / 3);
  const cos = Math.cos((angleDeg * Math.PI) / 180);
  const q = (v: number) => Math.round(v * 1e4);
  const groups = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const key = `${q(positions[i * 3] as number)},${q(positions[i * 3 + 1] as number)},${q(positions[i * 3 + 2] as number)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(i);
  }
  const col = (i: number) =>
    Math.max(
      0,
      Math.min(PALETTE_CELLS - 1, Math.floor(((uvs[i * 2] as number) ?? 0) * PALETTE_CELLS)),
    );
  const row = (i: number) => Math.floor(((uvs[i * 2 + 1] as number) ?? 0) * PALETTE_CELLS);
  const outN = new Float32Array(n * 3);
  const outUv = Float32Array.from(uvs);
  const shade = new Float32Array(n);
  const nx = (i: number) => (normals[i * 3] as number) ?? 0;
  const ny = (i: number) => (normals[i * 3 + 1] as number) ?? 0;
  const nz = (i: number) => (normals[i * 3 + 2] as number) ?? 0;
  for (const g of groups.values()) {
    for (const i of g) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let tone = 0;
      let count = 0;
      for (const j of g) {
        const dot = nx(i) * nx(j) + ny(i) * ny(j) + nz(i) * nz(j);
        if (dot < cos) continue;
        sx += nx(j);
        sy += ny(j);
        sz += nz(j);
        if (row(j) === row(i)) {
          tone += paletteShade(col(j));
          count++;
        }
      }
      const len = Math.hypot(sx, sy, sz) || 1;
      outN.set([sx / len, sy / len, sz / len], i * 3);
      shade[i] = (count > 0 ? tone / count : paletteShade(col(i))) / paletteShade(MID_SHADE);
      outUv[i * 2] = (MID_SHADE + 0.5) / PALETTE_CELLS;
    }
  }
  return { normals: outN, uvs: outUv, shade };
}

interface LoadedModel {
  raw: RawCreatureModel;
  /** Tono de cada vértice (ver smoothSurface). */
  shade: Float32Array;
  texture: BaseTexture | null;
  glow: BaseTexture | null;
  container: AssetContainer;
}

/** Tope del tono por vértice: los colores claros de la paleta ya llegaban al blanco y no deben pasar de él. */
const MAX_SHADE = 1.2;

/**
 * Colores por vértice que tiñen la textura: blanco (sin cambio), el color del jugador en las piezas del dueño y, en la
 * piel teñida (el Imp), ese color algo aclarado para que la piel conserve sus luces y sombras.
 */
export function ownerVertexColors(
  owner: Uint8Array,
  ownerColor: RGB,
  shade?: ArrayLike<number>,
): Float32Array {
  const skin = skinTint(ownerColor);
  const colors = new Float32Array(owner.length * 4);
  for (let i = 0; i < owner.length; i++) {
    const c = owner[i] === 1 ? ownerColor : owner[i] === 2 ? skin : null;
    const k = shade ? Math.min(MAX_SHADE, (shade[i] as number | undefined) ?? 1) : 1;
    colors.set(c ? [c[0] * k, c[1] * k, c[2] * k, 1] : [k, k, k, 1], i * 4);
  }
  return colors;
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
          const smooth = smoothSurface(read.raw.positions, read.raw.normals, read.raw.uvs);
          const raw = { ...read.raw, normals: smooth.normals, uvs: smooth.uvs };
          this.loaded.set(id, {
            raw,
            texture: read.texture,
            glow: read.glow,
            shade: smooth.shade,
            container: c,
          });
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
  ): { mesh: Mesh; rig: Rig; texture: BaseTexture | null; glow: BaseTexture | null } | null {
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
    vd.colors = ownerVertexColors(g.owner, ownerColor, m.shade);
    vd.applyToMesh(mesh);
    return { mesh, rig: g.rig, texture: m.texture, glow: m.glow };
  }

  dispose(): void {
    for (const m of this.loaded.values()) m.container.dispose();
    this.loaded.clear();
  }
}
