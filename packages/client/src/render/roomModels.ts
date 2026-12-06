/**
 * Modelos .glb de las salas, hechos en Blender (`assets/models/rooms`, declarados en `assets/assetManifest.json`). Se
 * cargan una vez, en segundo plano, al crear la vista; mientras no estén (o si no cargan) la sala usa sus piezas hechas
 * en código.
 *
 * Hay dos clases de modelo:
 * - Modelo entero (el Portal): se pone en el centro de la sala. Los nodos que se llaman `Spiral` giran.
 * - Kit de muebles (las demás salas; script `build_room_kits.py`): nodos de primer nivel `floor_*`, `edge_*`, `corner_*`,
 *   `wall_*`, `tile_*` y `center` (ver `KitPieces` y `kitLayout` en `roomProps.ts`). Sus materiales pasan a ser lisos y
 *   apagados, como los de las piezas en código: bajo la exposición y el bloom de la mazmorra, un color claro ya brilla.
 */
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Matrix } from '@babylonjs/core/Maths/math.vector';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { registerBuiltInLoaders } from '@babylonjs/loaders/dynamic';
import portalUrl from '../../../../assets/models/rooms/room_portal.glb?url';
import heartUrl from '../../../../assets/models/rooms/room_heart.glb?url';
import lairUrl from '../../../../assets/models/rooms/room_lair.glb?url';
import hatcheryUrl from '../../../../assets/models/rooms/room_hatchery.glb?url';
import treasuryUrl from '../../../../assets/models/rooms/room_treasury.glb?url';
import trainingUrl from '../../../../assets/models/rooms/room_training.glb?url';
import libraryUrl from '../../../../assets/models/rooms/room_library.glb?url';
import tortureUrl from '../../../../assets/models/rooms/room_torture.glb?url';
import workshopUrl from '../../../../assets/models/rooms/room_workshop.glb?url';
import graveyardUrl from '../../../../assets/models/rooms/room_graveyard.glb?url';
import templeUrl from '../../../../assets/models/rooms/room_temple.glb?url';
import casinoUrl from '../../../../assets/models/rooms/room_casino.glb?url';
import combatPitUrl from '../../../../assets/models/rooms/room_combat_pit.glb?url';
import prisonUrl from '../../../../assets/models/rooms/room_prison.glb?url';
import {
  animatedKind,
  kitDiffuse,
  kitEmissive,
  kitPiecesOf,
  type AnimatedKind,
  type KitPieces,
} from './roomProps';

/** Dónde está el .glb de cada `modelId` de sala (el empaquetador le pone la ruta final, también en GitHub Pages). */
export const ROOM_MODEL_URLS: Readonly<Record<string, string>> = {
  room_portal: portalUrl,
  room_heart: heartUrl,
  room_lair: lairUrl,
  room_hatchery: hatcheryUrl,
  room_treasury: treasuryUrl,
  room_training: trainingUrl,
  room_library: libraryUrl,
  room_torture: tortureUrl,
  room_workshop: workshopUrl,
  room_graveyard: graveyardUrl,
  room_temple: templeUrl,
  room_casino: casinoUrl,
  room_combat_pit: combatPitUrl,
  room_prison: prisonUrl,
};

/** Nombre de los nodos del modelo que giran (el remolino del Portal). */
export const SPIN_NODE = 'Spiral';

export interface RoomModelInstance {
  root: TransformNode;
  /** Nodos que giran sobre su eje vertical. */
  spin: TransformNode[];
}

/** Una sala montada con un kit: una malla por material (fijas) y las piezas animadas, cada una con su tile. */
export interface KitRoomMeshes {
  still: Mesh[];
  animated: Array<{ mesh: Mesh; kind: AnimatedKind; tile: number }>;
  /**
   * Piezas enteras que se mueven solas (los muñecos de entrenamiento): una malla por pieza con los colores de sus
   * materiales en los vértices, el origen en su base y su giro en y (`yaw`).
   */
  swaying: Array<{ mesh: Mesh; tile: number; yaw: number }>;
}

/** Triángulos de un material: posiciones, normales e índices. */
interface PieceGeometry {
  material: Material;
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

interface PieceTemplate {
  /** Mallas fijas, en el espacio de la pieza. */
  still: PieceGeometry[];
  /** Mallas animadas, en el suyo, con su posición dentro de la pieza (`local`). */
  animated: Array<PieceGeometry & { kind: AnimatedKind; local: Matrix }>;
}

/**
 * Índices con el giro de los triángulos invertido: los del .glb van en el sentido contrario al de las mallas que se
 * crean a mano en esta escena (el cargador lo compensa en las suyas; aquí se compensa al copiar).
 */
export function ccwToCw(indices: ArrayLike<number>): Uint32Array {
  const out = new Uint32Array(indices.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    out[i] = indices[i]!;
    out[i + 1] = indices[i + 2]!;
    out[i + 2] = indices[i + 1]!;
  }
  return out;
}

/** La geometría movida por `m` (normales renormalizadas). */
function transformed(g: PieceGeometry, m: Matrix): PieceGeometry {
  const positions = new Float32Array(g.positions.length);
  const normals = new Float32Array(g.normals.length);
  const v = new Vector3();
  for (let i = 0; i < g.positions.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(
      g.positions[i]!,
      g.positions[i + 1]!,
      g.positions[i + 2]!,
      m,
      v,
    );
    positions[i] = v.x;
    positions[i + 1] = v.y;
    positions[i + 2] = v.z;
    Vector3.TransformNormalFromFloatsToRef(
      g.normals[i]!,
      g.normals[i + 1]!,
      g.normals[i + 2]!,
      m,
      v,
    );
    v.normalize();
    normals[i] = v.x;
    normals[i + 1] = v.y;
    normals[i + 2] = v.z;
  }
  return { material: g.material, positions, normals, indices: g.indices };
}

/** Varias geometrías del mismo material en una. */
function merged(material: Material, list: readonly PieceGeometry[]): PieceGeometry {
  let nv = 0;
  let ni = 0;
  for (const g of list) {
    nv += g.positions.length;
    ni += g.indices.length;
  }
  const out: PieceGeometry = {
    material,
    positions: new Float32Array(nv),
    normals: new Float32Array(nv),
    indices: new Uint32Array(ni),
  };
  let ov = 0;
  let oi = 0;
  for (const g of list) {
    out.positions.set(g.positions, ov);
    out.normals.set(g.normals, ov);
    const base = ov / 3;
    for (let i = 0; i < g.indices.length; i++) out.indices[oi + i] = g.indices[i]! + base;
    ov += g.positions.length;
    oi += g.indices.length;
  }
  return out;
}

function toMesh(name: string, g: PieceGeometry, scene: Scene): Mesh {
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = g.positions;
  vd.normals = g.normals;
  vd.indices = g.indices;
  vd.applyToMesh(mesh);
  mesh.material = g.material;
  mesh.isPickable = false;
  return mesh;
}

let loadersReady = false;

/** Registra el cargador de .glb de Babylon (una sola vez). */
export function ensureGltfLoaders(): void {
  if (!loadersReady) {
    registerBuiltInLoaders();
    loadersReady = true;
  }
}

/** Los materiales del .glb pasan a lisos (`StandardMaterial`) y apagados (`kitDiffuse`, `kitEmissive`). */
function toPlainMaterials(c: AssetContainer, scene: Scene): void {
  const swap = new Map<unknown, StandardMaterial>();
  for (const m of c.materials) {
    if (!(m instanceof PBRMaterial)) continue;
    const s = new StandardMaterial(`kit_${m.name}`, scene);
    const a = m.albedoColor;
    s.diffuseColor = new Color3(...kitDiffuse([a.r, a.g, a.b]));
    s.specularColor = new Color3(0.12, 0.11, 0.1).scale(m.metallic ?? 0);
    s.specularPower = 32;
    const em = m.emissiveColor;
    const e = kitEmissive([em.r, em.g, em.b], m.emissiveIntensity || 1);
    if (e) s.emissiveColor = new Color3(...e);
    swap.set(m, s);
  }
  for (const mesh of c.meshes) {
    const s = swap.get(mesh.material);
    if (s) mesh.material = s;
  }
  for (const m of swap.keys()) (m as PBRMaterial).dispose();
  c.materials = [...swap.values()];
}

export class RoomModels {
  private readonly loaded = new Map<string, AssetContainer>();
  /** Piezas de cada kit, por clase. */
  private readonly kits = new Map<string, KitPieces>();
  /** Geometría de cada pieza de kit (`modelo/pieza`), preparada al usarla por primera vez. */
  private readonly templates = new Map<string, PieceTemplate>();

  /** `onLoaded` avisa cuando llega un modelo, para rehacer las salas que lo usan. */
  constructor(
    private readonly scene: Scene,
    onLoaded: () => void,
  ) {
    ensureGltfLoaders();
    for (const [id, url] of Object.entries(ROOM_MODEL_URLS)) {
      LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' })
        .then((c) => {
          const pieces = kitPiecesOf((c.rootNodes[0]?.getChildren() ?? []).map((n) => n.name));
          const { floors, edges, corners, walls, tiles, center } = pieces;
          if (center || [floors, edges, corners, walls, tiles].some((l) => l.length > 0)) {
            toPlainMaterials(c, scene);
            this.kits.set(id, pieces);
          }
          this.loaded.set(id, c);
          onLoaded();
        })
        .catch(() => {
          // Sin el modelo, la sala sigue con sus piezas hechas en código.
        });
    }
  }

  /** Si el modelo es un kit de muebles ya cargado: sus piezas por clase. */
  kit(modelId: string): KitPieces | null {
    return this.kits.get(modelId) ?? null;
  }

  /** Una copia del modelo en la escena, o null si aún no ha cargado. */
  instantiate(modelId: string, name: string): RoomModelInstance | null {
    const c = this.loaded.get(modelId);
    if (!c) return null;
    const inst = c.instantiateModelsToScene((n) => `${name}_${n}`, false);
    const root = inst.rootNodes[0] as TransformNode | undefined;
    if (!root) return null;
    const spin: TransformNode[] = [];
    for (const node of root.getChildTransformNodes(false)) {
      if (node.name.endsWith(`_${SPIN_NODE}`)) {
        node.rotationQuaternion = null;
        spin.push(node);
      }
    }
    for (const m of root.getChildMeshes(false)) m.isPickable = false;
    return { root, spin };
  }

  /**
   * Geometría de una pieza del kit, preparada una vez: las mallas fijas ya puestas en el espacio de la pieza y las
   * animadas en el suyo, con su posición dentro de la pieza. Null si el kit no ha cargado o no tiene esa pieza.
   */
  private template(modelId: string, piece: string): PieceTemplate | null {
    const key = `${modelId}/${piece}`;
    const hit = this.templates.get(key);
    if (hit) return hit;
    const c = this.loaded.get(modelId);
    const top = c?.rootNodes[0]?.getChildren().find((n) => n.name === piece) as
      TransformNode | undefined;
    if (!top) return null;
    c!.rootNodes[0]!.computeWorldMatrix(true);
    const inv = top.computeWorldMatrix(true).clone().invert();
    const t: PieceTemplate = { still: [], animated: [] };
    for (const m of top.getChildMeshes(false)) {
      const positions = m.getVerticesData(VertexBuffer.PositionKind);
      const normals = m.getVerticesData(VertexBuffer.NormalKind);
      const indices = m.getIndices();
      if (!positions || !normals || !indices || !m.material || positions.length === 0) continue;
      const rel = m.computeWorldMatrix(true).multiply(inv);
      const g: PieceGeometry = {
        material: m.material,
        positions: Float32Array.from(positions),
        normals: Float32Array.from(normals),
        indices: ccwToCw(indices),
      };
      const kind = animatedKind(m.name) ?? animatedKind(m.parent?.name ?? '');
      if (kind) t.animated.push({ ...g, kind, local: rel.clone() });
      else t.still.push(transformed(g, rel));
    }
    this.templates.set(key, t);
    return t;
  }

  /**
   * Las piezas de un kit puestas en una sala (`matrix`: dónde va cada una), juntas: una malla por material con todas
   * las fijas y una malla suelta por pieza animada. Mucho más rápido que copiar cada pieza a la escena.
   */
  buildKit(
    modelId: string,
    placements: ReadonlyArray<{ piece: string; matrix: Matrix; tile: number }>,
    name: string,
    /** Piezas que van aparte para poder moverse (ver `KitRoomMeshes.swaying`). */
    swaying: ReadonlySet<string> = new Set(),
  ): KitRoomMeshes {
    const buckets = new Map<Material, PieceGeometry[]>();
    const out: KitRoomMeshes = { still: [], animated: [], swaying: [] };
    for (const p of placements) {
      const t = this.template(modelId, p.piece);
      if (!t) continue;
      if (swaying.has(p.piece) && t.still.length > 0) {
        const mesh = this.swayMesh(`${name}_sway${out.swaying.length}`, t.still);
        const scaling = new Vector3();
        const rotation = new Quaternion();
        const position = new Vector3();
        p.matrix.decompose(scaling, rotation, position);
        mesh.position.copyFrom(position);
        mesh.scaling.copyFrom(scaling);
        mesh.rotation = rotation.toEulerAngles();
        out.swaying.push({ mesh, tile: p.tile, yaw: mesh.rotation.y });
        continue;
      }
      for (const g of t.still) {
        const list = buckets.get(g.material) ?? [];
        list.push(transformed(g, p.matrix));
        buckets.set(g.material, list);
      }
      for (const a of t.animated) {
        const mesh = toMesh(`${name}_${a.kind}${out.animated.length}`, a, this.scene);
        const scaling = new Vector3();
        const rotation = new Quaternion();
        const position = new Vector3();
        a.local.multiply(p.matrix).decompose(scaling, rotation, position);
        mesh.position.copyFrom(position);
        mesh.scaling.copyFrom(scaling);
        mesh.rotation = rotation.toEulerAngles();
        out.animated.push({ mesh, kind: a.kind, tile: p.tile });
      }
    }
    let k = 0;
    for (const [material, list] of buckets)
      out.still.push(toMesh(`${name}_m${k++}`, merged(material, list), this.scene));
    return out;
  }

  private swayMat: StandardMaterial | null = null;

  /** Una pieza entera en una sola malla: el color de cada material pasa a sus vértices (una llamada de dibujo). */
  private swayMesh(name: string, parts: readonly PieceGeometry[]): Mesh {
    const all = merged(parts[0]!.material, parts);
    const colors = new Float32Array((all.positions.length / 3) * 4);
    let v = 0;
    for (const g of parts) {
      const m = g.material as StandardMaterial;
      const c = m.diffuseColor ?? new Color3(1, 1, 1);
      for (let i = 0; i < g.positions.length / 3; i++, v++) colors.set([c.r, c.g, c.b, 1], v * 4);
    }
    const mesh = toMesh(name, all, this.scene);
    mesh.setVerticesData(VertexBuffer.ColorKind, colors);
    if (!this.swayMat) {
      this.swayMat = new StandardMaterial('kitSwayMat', this.scene);
      this.swayMat.diffuseColor = new Color3(1, 1, 1);
      this.swayMat.specularColor = new Color3(0, 0, 0);
    }
    mesh.material = this.swayMat;
    return mesh;
  }

  dispose(): void {
    for (const c of this.loaded.values()) c.dispose();
    this.loaded.clear();
  }
}
