/**
 * Dibuja el terreno: un cubo por tipo de superficie (roca, losas, tierra, liso) con una instancia por tile (thin
 * instances), con altura y color por tile y su textura. Encima del suelo reclamado, una lámina con los ladrillos de esquina del
 * dueño en su color. Solo reescribe los tiles que cambian.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Constants } from '@babylonjs/core/Engines/constants';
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
  crystalPixels,
  obsidianGlowPixels,
  obsidianPixels,
  roughStonePixels,
  stoneBrickPixels,
  TEXTURE_SIZE,
} from './floorTextures';
import { InstanceSlots } from './instanceSlots';
import type { Surface, TileStyle } from './tileStyle';

const SURFACES: readonly Surface[] = [
  'rough',
  'earth',
  'brick',
  'dirt',
  'plain',
  'vein',
  'crystal',
  'obsidian',
];

/** Altura de la lámina de marcas sobre el suelo (evita que parpadee con él). */
const MARK_LIFT = 0.004;
/** Cuánto sobresale la funda de las vetas de la obsidiana por cada lado (evita que parpadee con el bloque). */
const GLOW_SKIN = 0.004;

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

/**
 * Cubo de lado 1 sin la cara de abajo (que nunca se ve): 10 triángulos por tile en vez de 12. En CreateBox las caras
 * van en orden delante, detrás, derecha, izquierda, arriba y abajo, 6 índices cada una.
 */
function openBox(scene: Scene, name: string) {
  const box = CreateBox(name, { size: 1 }, scene);
  const idx = box.getIndices();
  if (idx && idx.length === 36) box.setIndices(Array.from(idx).slice(0, 30));
  return box;
}

export class TerrainView {
  /** El cubo de cada superficie (el de la roca primero). */
  readonly meshes: Mesh[];
  /** Lámina con los ladrillos de esquina del dueño sobre el suelo reclamado. */
  readonly marks: Mesh;
  private readonly layers: Record<Surface, Layer>;
  private readonly markLayer: Layer;
  private readonly glowLayer: Layer;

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
      crystal: crystalPixels(),
      obsidian: obsidianPixels(),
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
      if (surface === 'obsidian') {
        // Vidrio: reflejo fuerte y concentrado (las vetas que brillan van en su propia capa, ver `glowLayer`).
        mat.specularColor = new Color3(0.5, 0.44, 0.62);
        mat.specularPower = 72;
      }
      return [surface, make(openBox(scene, `terrain-${surface}`), mat)] as const;
    });
    this.layers = Object.fromEntries(entries) as Record<Surface, Layer>;
    this.meshes = entries.map(([, l]) => l.mesh);

    const markMat = new StandardMaterial('claimMarkMat', scene);
    // Apagadas: el color del dueño se lee sin chillar sobre la piedra.
    markMat.diffuseColor = new Color3(0.6, 0.6, 0.6);
    markMat.specularColor = new Color3(0, 0, 0);
    // Un poco de brillo propio: los ladrillos del dueño se leen aunque haya penumbra.
    markMat.emissiveColor = new Color3(0.1, 0.1, 0.1);
    const markTex = texture(scene, 'claimMarkTex', claimMarkPixels());
    markTex.hasAlpha = true;
    markMat.diffuseTexture = markTex;
    markMat.useAlphaFromDiffuseTexture = true;
    // Con el sistema de mano derecha de la escena, la cara del plano queda del otro lado: se dibujan las dos.
    markMat.backFaceCulling = false;
    this.markLayer = make(CreateGround('claimMarks', { width: 1, height: 1 }, scene), markMat);
    this.marks = this.markLayer.mesh;

    // Vetas de la obsidiana: una funda apenas mayor que el bloque que suma luz morada (mezcla aditiva, sin luces).
    // En StandardMaterial el brillo propio se multiplica por el color del tile, y en la roca casi negra no se vería.
    // El color de cada instancia es la niebla: en la niebla recordada brilla a medias.
    const glowMat = new StandardMaterial('obsidianGlowMat', scene);
    glowMat.disableLighting = true;
    glowMat.diffuseColor = new Color3(0, 0, 0);
    glowMat.specularColor = new Color3(0, 0, 0);
    glowMat.emissiveColor = new Color3(1, 1, 1);
    glowMat.diffuseTexture = texture(scene, 'obsidianGlowTex', obsidianGlowPixels());
    glowMat.alphaMode = Constants.ALPHA_ADD;
    glowMat.alpha = 0.999;
    const shell = CreateBox('obsidianGlow', { size: 1 + 2 * GLOW_SKIN }, scene);
    const sIdx = shell.getIndices();
    if (sIdx && sIdx.length === 36) shell.setIndices(Array.from(sIdx).slice(0, 30));
    this.glowLayer = make(shell, glowMat);
  }

  /** Aplica el aspecto de los tiles que cambiaron. */
  /** El agua y la lava fluyen: su textura se desliza despacio. */
  animate(timeSeconds: number): void {
    const tex = (this.layers.plain.mesh.material as StandardMaterial | null)?.diffuseTexture as
      Texture | null | undefined;
    if (tex) {
      tex.uOffset = (timeSeconds * 0.03) % 1;
      tex.vOffset = (Math.sin(timeSeconds * 0.4) * 0.04 + 1) % 1;
    }
    // Oro y diamante relucen: un brillo propio que sube y baja despacio (el diamante, más vivo).
    const glow = (surface: Surface, base: number, amp: number, speed: number) => {
      const mat = this.layers[surface].mesh.material as StandardMaterial | null;
      if (!mat) return;
      const k = base + amp * (0.5 + 0.5 * Math.sin(timeSeconds * speed));
      mat.emissiveColor.set(k, k, k);
    };
    glow('vein', 0.04, 0.08, 1.6);
    // Las vetas de la obsidiana laten muy despacio, sin apagarse del todo.
    const obs = this.glowLayer.mesh.material as StandardMaterial | null;
    if (obs) {
      const k = 0.42 + 0.25 * (0.5 + 0.5 * Math.sin(timeSeconds * 0.9));
      obs.emissiveColor.set(k, k, k);
    }
    glow('crystal', 0.08, 0.14, 2.3);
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
      if (s.glow)
        this.glowLayer.slots.set(i, x, z, s.height, s.height / 2, [s.glow, s.glow, s.glow]);
      else this.glowLayer.slots.remove(i);
      if (s.mark) this.markLayer.slots.set(i, x, z, 1, s.height + MARK_LIFT, s.mark);
      else this.markLayer.slots.remove(i);
    }
    for (const layer of [...Object.values(this.layers), this.markLayer, this.glowLayer]) {
      if (!layer.slots.dirty) continue;
      layer.mesh.thinInstanceCount = Math.max(1, layer.slots.count);
      layer.mesh.thinInstanceBufferUpdated('matrix');
      layer.mesh.thinInstanceBufferUpdated('color');
      layer.slots.dirty = false;
    }
  }
}
