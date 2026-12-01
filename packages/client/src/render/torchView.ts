/**
 * Dibuja las antorchas de pared (`torches.ts`): un soporte de hierro clavado en la cara del muro y una llama que
 * titila. Instancias ligeras: un soporte y una llama por antorcha, en dos mallas.
 */
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';
import type { TorchSpot } from './torches';

/** Altura de la llama sobre el suelo (si el muro dibujado es más bajo, baja con él). */
const FLAME_Y = 1.05;
/** Muros más bajos que esto (los delanteros recortados mucho) no llevan antorcha. */
const MIN_WALL = 0.55;

export class TorchView {
  private readonly bracket: Mesh;
  private readonly flame: Mesh;
  private spots: Array<{ x: number; y: number; z: number; phase: number }> = [];
  private flameBuf = new Float32Array(16);

  constructor(scene: Scene) {
    const iron = new StandardMaterial('torchIron', scene);
    iron.diffuseColor = new Color3(0.16, 0.13, 0.11);
    iron.specularColor = new Color3(0.25, 0.2, 0.12);
    this.bracket = CreateBox('torchBracket', { width: 0.09, height: 0.26, depth: 0.12 }, scene);
    this.bracket.material = iron;
    const fire = new StandardMaterial('torchFire', scene);
    fire.diffuseColor = new Color3(0, 0, 0);
    fire.specularColor = new Color3(0, 0, 0);
    // Muy por encima de 1: el bloom la hace brillar.
    fire.emissiveColor = new Color3(1.9, 0.48, 0.07);
    fire.disableLighting = true;
    this.flame = CreateSphere('torchFlame', { diameter: 0.15, segments: 6 }, scene);
    this.flame.material = fire;
    for (const m of [this.bracket, this.flame]) {
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;
      m.thinInstanceCount = 0;
    }
  }

  /** Coloca las antorchas (`shownHeight`: la altura dibujada de cada muro, ya recortada). */
  set(spots: readonly TorchSpot[], width: number, shownHeight: (i: number) => number): void {
    this.spots = [];
    const brackets: number[] = [];
    for (const s of spots) {
      const h = shownHeight(s.wall);
      if (h < MIN_WALL) continue;
      const wx = s.wall % width;
      const wz = Math.floor(s.wall / width);
      const y = Math.min(FLAME_Y, h - 0.2);
      const x = wx + s.dx * 0.53;
      const z = wz + s.dy * 0.53;
      Matrix.Translation(x, y - 0.17, z).copyToArray(brackets, brackets.length);
      this.spots.push({
        x: wx + s.dx * 0.58,
        y,
        z: wz + s.dy * 0.58,
        phase: (s.wall * 0.37) % 6.28,
      });
    }
    this.bracket.thinInstanceSetBuffer('matrix', new Float32Array(brackets), 16, true);
    this.bracket.thinInstanceCount = this.spots.length;
    this.flameBuf = new Float32Array(this.spots.length * 16);
    this.flame.thinInstanceSetBuffer('matrix', this.flameBuf, 16, false);
    this.flame.thinInstanceCount = this.spots.length;
  }

  /** La llama titila: crece y encoge un poco, cada una a su ritmo. */
  animate(t: number): void {
    if (this.spots.length === 0) return;
    const m = new Matrix();
    const s = new Vector3();
    const p = new Vector3();
    const q = Quaternion.Identity();
    this.spots.forEach((sp, k) => {
      const f = 0.85 + 0.12 * Math.sin(t * 11 + sp.phase) + 0.08 * Math.sin(t * 23 + sp.phase * 2);
      s.set(f, f * 1.7, f);
      p.set(sp.x, sp.y + 0.05 * f, sp.z);
      Matrix.ComposeToRef(s, q, p, m);
      m.copyToArray(this.flameBuf, k * 16);
    });
    this.flame.thinInstanceBufferUpdated('matrix');
  }
}
