/** Dibuja las piedras rodantes en camino: una esfera de roca que rueda y gira (ver `feel/boulderRoll.ts`). */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';
import { BOULDER_RADIUS, boulderPose, type BoulderRoll } from '../feel/boulderRoll';

export class BoulderView {
  private readonly rolls: Array<{ roll: BoulderRoll; mesh: Mesh }> = [];
  private readonly mat: StandardMaterial;

  constructor(private readonly scene: Scene) {
    this.mat = new StandardMaterial('boulderMat', scene);
    this.mat.diffuseColor = new Color3(0.5, 0.45, 0.4);
    this.mat.specularColor = new Color3(0.05, 0.05, 0.05);
  }

  add(roll: BoulderRoll): void {
    // Pocos segmentos y un poco achatada: se ve como una roca y se nota que gira.
    const mesh = CreateSphere(
      'boulder',
      {
        diameterX: 2 * BOULDER_RADIUS,
        diameterY: 1.8 * BOULDER_RADIUS,
        diameterZ: 2 * BOULDER_RADIUS,
        segments: 5,
      },
      this.scene,
    );
    mesh.material = this.mat;
    mesh.isPickable = false;
    this.rolls.push({ roll, mesh });
  }

  update(now: number): void {
    for (let k = this.rolls.length - 1; k >= 0; k--) {
      const { roll, mesh } = this.rolls[k]!;
      const p = boulderPose(roll, now);
      if (p.done) {
        mesh.dispose();
        this.rolls.splice(k, 1);
        continue;
      }
      mesh.position.set(p.x, BOULDER_RADIUS * p.scale, p.z);
      mesh.scaling.setAll(p.scale);
      // Gira sobre el eje perpendicular a su camino (rueda hacia delante).
      mesh.rotation.set(roll.dy * p.spin, 0, -roll.dx * p.spin);
    }
  }
}
