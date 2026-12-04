/**
 * Modelos .glb de las salas, hechos en Blender (`assets/models/rooms`, declarados en `assets/assetManifest.json`). Se
 * cargan una vez, en segundo plano, al crear la vista; mientras no estén (o si no cargan) la sala usa sus piezas hechas
 * en código. Los nodos que se llaman `Spiral` giran sobre su eje vertical.
 */
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { registerBuiltInLoaders } from '@babylonjs/loaders/dynamic';
import portalUrl from '../../../../assets/models/rooms/room_portal.glb?url';

/** Dónde está el .glb de cada `modelId` de sala (el empaquetador le pone la ruta final, también en GitHub Pages). */
export const ROOM_MODEL_URLS: Readonly<Record<string, string>> = {
  room_portal: portalUrl,
};

/** Nombre de los nodos del modelo que giran (el remolino del Portal). */
export const SPIN_NODE = 'Spiral';

export interface RoomModelInstance {
  root: TransformNode;
  /** Nodos que giran sobre su eje vertical. */
  spin: TransformNode[];
}

let loadersReady = false;

/** Registra el cargador de .glb de Babylon (una sola vez). */
export function ensureGltfLoaders(): void {
  if (!loadersReady) {
    registerBuiltInLoaders();
    loadersReady = true;
  }
}

export class RoomModels {
  private readonly loaded = new Map<string, AssetContainer>();

  /** `onLoaded` avisa cuando llega un modelo, para rehacer las salas que lo usan. */
  constructor(
    private readonly scene: Scene,
    onLoaded: () => void,
  ) {
    ensureGltfLoaders();
    for (const [id, url] of Object.entries(ROOM_MODEL_URLS)) {
      LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' })
        .then((c) => {
          this.loaded.set(id, c);
          onLoaded();
        })
        .catch(() => {
          // Sin el modelo, la sala sigue con sus piezas hechas en código.
        });
    }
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

  dispose(): void {
    for (const c of this.loaded.values()) c.dispose();
    this.loaded.clear();
  }
}
