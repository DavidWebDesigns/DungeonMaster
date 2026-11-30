/**
 * Dibuja el terreno: un cubo por tipo de superficie (roca, losas, tierra, liso) con una instancia por tile (thin
 * instances), con altura y color por tile y su textura. Encima del suelo reclamado, una lámina con los ladrillos de esquina del
 * dueño en su color. Solo reescribe los tiles que cambian.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
// Efectos laterales: añaden los métodos de instancias ligeras (thinInstance*) a Mesh.
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';
import {
  claimMarkPixels,
  dirtPixels,
  earthPixels,
  liquidPixels,
  veinPixels,
  roughStonePixels,
  stoneBrickPixels,
  TEXTURE_SIZE,
} from './floorTextures';
import { InstanceSlots } from './instanceSlots';
import type { Surface, TileStyle } from './tileStyle';

const SURFACES: readonly Surface[] = ['rough', 'earth', 'brick', 'dirt', 'plain', 'vein'];

/** Altura de la lámina de marcas sobre el suelo (evita que parpadee con él). */
const MARK_LIFT = 0.004;

interface Layer {
  mesh: Mesh;
  slots: InstanceSlots;
}

function texture(scene: Scene, name: string, pixels: Uint8Array): RawTexture {
  const tex = RawTexture.CreateRGBATexture(
    pixels,
    TEXTURE_SIZE,
    TEXTURE_SIZE,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  tex.name = name;
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  // La cámara mira el suelo en diagonal: el filtrado anisótropo evita que las losas se emborronen a lo lejos.
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

export class TerrainView {
  /** El cubo de cada superficie (el de la roca primero). */
  readonly meshes: Mesh[];
  /** Lámina con los ladrillos de esquina del dueño sobre el suelo reclamado. */
  readonly marks: Mesh;
  private readonly layers: Record<Surface, Layer>;
  private readonly markLayer: Layer;

  constructor(
    scene: Scene,
    private readonly width: number,
    height: number,
  ) {
    const total = width * height;
    const pixels: Record<Surface, Uint8Array | null> = {
      rough: roughStonePixels(),
      earth: earthPixels(),
      brick: stoneBrickPixels(),
      dirt: dirtPixels(),
      plain: liquidPixels(),
      vein: veinPixels(),
    };
    const make = (mesh: Mesh, mat: StandardMaterial): Layer => {
      const layer: Layer = { mesh, slots: new InstanceSlots(total) };
      mesh.material = mat;
      mesh.thinInstanceSetBuffer('matrix', layer.slots.matrices, 16, false);
      mesh.thinInstanceSetBuffer('color', layer.slots.colors, 4, false);
      // Nunca a 0: si valiera 0 al compilar el material, quedaría sin colores por instancia (el hueco 0 vacío
      // tiene matriz a cero y no se ve).
      mesh.thinInstanceCount = 1;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.isPickable = false;
      return layer;
    };
    const entries = SURFACES.map((surface) => {
      const mat = new StandardMaterial(`terrainMat-${surface}`, scene);
      mat.diffuseColor = new Color3(1, 1, 1);
      mat.specularColor = new Color3(0, 0, 0);
      const px = pixels[surface];
      if (px) mat.diffuseTexture = texture(scene, `terrainTex-${surface}`, px);
      return [surface, make(CreateBox(`terrain-${surface}`, { size: 1 }, scene), mat)] as const;
    });
    this.layers = Object.fromEntries(entries) as Record<Surface, Layer>;
    this.meshes = entries.map(([, l]) => l.mesh);

    const markMat = new StandardMaterial('claimMarkMat', scene);
    markMat.diffuseColor = new Color3(1, 1, 1);
    markMat.specularColor = new Color3(0, 0, 0);
    // Un poco de brillo propio: los ladrillos del dueño se leen aunque haya penumbra.
    markMat.emissiveColor = new Color3(0.25, 0.25, 0.25);
    const markTex = texture(scene, 'claimMarkTex', claimMarkPixels());
    markTex.hasAlpha = true;
    markMat.diffuseTexture = markTex;
    markMat.useAlphaFromDiffuseTexture = true;
    // Con el sistema de mano derecha de la escena, la cara del plano queda del otro lado: se dibujan las dos.
    markMat.backFaceCulling = false;
    this.markLayer = make(CreateGround('claimMarks', { width: 1, height: 1 }, scene), markMat);
    this.marks = this.markLayer.mesh;
  }

  /** Aplica el aspecto de los tiles que cambiaron. */
  /** El agua y la lava fluyen: su textura se desliza despacio. */
  animate(timeSeconds: number): void {
    const tex = (this.layers.plain.mesh.material as StandardMaterial | null)?.diffuseTexture as
      Texture | null | undefined;
    if (!tex) return;
    tex.uOffset = (timeSeconds * 0.03) % 1;
    tex.vOffset = (Math.sin(timeSeconds * 0.4) * 0.04 + 1) % 1;
  }

  update(changed: readonly number[], styles: readonly TileStyle[]): void {
    if (changed.length === 0) return;
    for (const i of changed) {
      const s = styles[i];
      if (!s) continue;
      const x = i % this.width;
      const z = Math.floor(i / this.width);
      // Si cambió de superficie (muro excavado, suelo reclamado), sale de la capa anterior.
      for (const surface of SURFACES)
        if (surface !== s.surface) this.layers[surface].slots.remove(i);
      this.layers[s.surface].slots.set(i, x, z, s.height, s.height / 2, s.color);
      if (s.mark) this.markLayer.slots.set(i, x, z, 1, s.height + MARK_LIFT, s.mark);
      else this.markLayer.slots.remove(i);
    }
    for (const layer of [...Object.values(this.layers), this.markLayer]) {
      if (!layer.slots.dirty) continue;
      layer.mesh.thinInstanceCount = Math.max(1, layer.slots.count);
      layer.mesh.thinInstanceBufferUpdated('matrix');
      layer.mesh.thinInstanceBufferUpdated('color');
      layer.slots.dirty = false;
    }
  }
}
