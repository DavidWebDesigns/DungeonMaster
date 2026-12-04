/**
 * Modelos .glb de las salas, hechos en Blender (`assets/models/rooms`, declarados en `assets/assetManifest.json`). Se
 * cargan una vez, en segundo plano, al crear la vista; mientras no estén (o si no cargan) la sala usa sus piezas hechas
 * en código.
 *
 * Hay dos clases de modelo:
 * - Modelo entero (el Portal): se pone en el centro de la sala. Los nodos que se llaman `Spiral` giran.
 * - Kit de muebles (las demás salas; script `build_room_kits.py`): nodos de primer nivel `tile_a`, `tile_b`… (el mueble
 *   de un tile, en variantes) y `center` (una pieza en el centro de la sala). Sus materiales pasan a ser lisos, como los
 *   de las piezas en código, para que se vean igual bajo la luz de la mazmorra.
 */
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Node } from '@babylonjs/core/node';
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
import { animatedKind, type AnimatedKind } from './roomProps';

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

/** Un mueble de un kit puesto en la escena: su raíz, sus mallas fijas y las animadas (por clase). */
export interface KitPieceInstance {
  root: TransformNode;
  still: AbstractMesh[];
  animated: Array<{ mesh: AbstractMesh; kind: AnimatedKind }>;
}

let loadersReady = false;

/** Registra el cargador de .glb de Babylon (una sola vez). */
export function ensureGltfLoaders(): void {
  if (!loadersReady) {
    registerBuiltInLoaders();
    loadersReady = true;
  }
}

/** Nombre del nodo de primer nivel (hijo de la raíz del .glb) del que cuelga `n`. */
function topName(n: Node): string {
  let cur: Node = n;
  while (cur.parent && cur.parent.parent) cur = cur.parent;
  return cur.name;
}

/** Los materiales del .glb pasan a lisos (`StandardMaterial`), con el color en el mismo espacio que las piezas en código. */
function toPlainMaterials(c: AssetContainer, scene: Scene): void {
  const swap = new Map<unknown, StandardMaterial>();
  for (const m of c.materials) {
    if (!(m instanceof PBRMaterial)) continue;
    const s = new StandardMaterial(`kit_${m.name}`, scene);
    s.diffuseColor = m.albedoColor.toGammaSpace();
    const metal = m.metallic ?? 0;
    s.specularColor = new Color3(0.25, 0.24, 0.22).scale(metal);
    s.specularPower = 24;
    const e = m.emissiveColor.toGammaSpace().scale(Math.min(1.8, m.emissiveIntensity || 1));
    if (e.r + e.g + e.b > 0.01) s.emissiveColor = e;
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
  /** Variantes de mueble (`tile_a`…) y si hay pieza central, por kit. */
  private readonly kits = new Map<string, { tiles: string[]; center: boolean }>();

  /** `onLoaded` avisa cuando llega un modelo, para rehacer las salas que lo usan. */
  constructor(
    private readonly scene: Scene,
    onLoaded: () => void,
  ) {
    ensureGltfLoaders();
    for (const [id, url] of Object.entries(ROOM_MODEL_URLS)) {
      LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' })
        .then((c) => {
          const top = (c.rootNodes[0]?.getChildren() ?? []).map((n) => n.name);
          const tiles = top.filter((n) => n.startsWith('tile_')).sort();
          const center = top.includes('center');
          if (tiles.length > 0 || center) {
            toPlainMaterials(c, scene);
            this.kits.set(id, { tiles, center });
          }
          this.loaded.set(id, c);
          onLoaded();
        })
        .catch(() => {
          // Sin el modelo, la sala sigue con sus piezas hechas en código.
        });
    }
  }

  /** Si el modelo es un kit de muebles ya cargado: sus variantes por tile y si tiene pieza central. */
  kit(modelId: string): { tiles: readonly string[]; center: boolean } | null {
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
   * Una copia de un mueble del kit (`tile_a`, `center`…). Son copias de verdad (no instancias), para poder juntarlas
   * por material con las del resto de la sala.
   */
  instantiatePiece(modelId: string, piece: string, name: string): KitPieceInstance | null {
    const c = this.loaded.get(modelId);
    if (!c) return null;
    const inst = c.instantiateModelsToScene((n) => `${name}_${n}`, false, {
      doNotInstantiate: true,
      predicate: (e) => !e.parent || topName(e as Node) === piece,
    });
    const root = inst.rootNodes[0] as TransformNode | undefined;
    if (!root) return null;
    const still: AbstractMesh[] = [];
    const animated: KitPieceInstance['animated'] = [];
    for (const m of root.getChildMeshes(false)) {
      m.isPickable = false;
      if (m.getTotalVertices() === 0) continue;
      const kind = animatedKind(m.name.slice(name.length + 1));
      if (kind) {
        m.rotationQuaternion = null;
        animated.push({ mesh: m, kind });
      } else still.push(m);
    }
    return { root, still, animated };
  }

  dispose(): void {
    for (const c of this.loaded.values()) c.dispose();
    this.loaded.clear();
  }
}
